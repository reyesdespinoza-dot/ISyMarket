import { expect, test } from "bun:test";
import { runStudioOrchestrator } from "../src/agents/orchestrator";
import { callTool } from "../src/agents/workbench";
import {
  FLUX_CALL_BUDGET_MICROUSD,
  releaseAiGeneration,
  reserveAiGeneration,
} from "../src/commerce/ai_generation";
import { MAX_IMAGE_BYTES } from "../src/commerce/assets";
import { uploadSiteMedia } from "../src/commerce/sites";
import { authenticate } from "../src/core/auth";
import { MarketError } from "../src/core/util";
import { harness } from "./helpers";

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const FLUX_BASE64 = PNG_BASE64 + " ".repeat(40);

async function store() {
  const h = harness();
  const merchant = await h.user("aiquota" + Math.random().toString(36).slice(2, 8));
  const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Budgeted Studio" });
  const site = await merchant.call("POST", "/v1/sites", {
    provider_id: provider.json.id,
    slug: "aiquota-" + Math.random().toString(36).slice(2, 8),
    name: "Budgeted Studio",
  });
  return { h, merchant, providerId: provider.json.id as string, siteId: site.json.id as string };
}

async function mintGenerationAgent(
  s: Awaited<ReturnType<typeof store>>,
  limits: { generations?: number; objects?: number } = {},
) {
  const generations = limits.generations ?? 1;
  const objects = limits.objects ?? generations;
  const response = await s.merchant.call("POST", "/v1/tokens/agent", {
    provider_id: s.providerId,
    scopes: ["site:write", "ai:generate"],
    ai_generation: {
      site_id: s.siteId,
      max_generations: generations,
      max_spend_microusd: generations * FLUX_CALL_BUDGET_MICROUSD,
      max_media_bytes: objects * MAX_IMAGE_BYTES,
      max_media_objects: objects,
      ttl_s: 600,
    },
  });
  expect(response.status).toBe(201);
  return { response, principal: authenticate(s.h.db, "Bearer " + response.json.token) };
}

test("site:write cannot reach NVIDIA without a human-approved generation grant", async () => {
  const s = await store();
  const token = await s.merchant.call("POST", "/v1/tokens/agent", { provider_id: s.providerId, scopes: ["site:write"] });
  const original = process.env.ISYMARKET_NIM_API_KEY;
  process.env.ISYMARKET_NIM_API_KEY = "not-sent";
  try {
    const result = (await callTool(s.h.db, "Bearer " + token.json.token, s.siteId, "assets_generate_image", { prompt: "a safe product photo" })) as any;
    expect(result.error.code).toBe("FORBIDDEN");
    expect((s.h.db.query("SELECT count(*) AS n FROM ai_generation_leases").get() as { n: number }).n).toBe(0);
    expect((s.h.db.query("SELECT count(*) AS n FROM site_media").get() as { n: number }).n).toBe(0);

    s.h.db.query("UPDATE api_tokens SET scopes = ? WHERE id = ?").run(JSON.stringify(["site:write", "ai:generate"]), token.json.token_id);
    const tampered = authenticate(s.h.db, "Bearer " + token.json.token);
    let denied: unknown;
    try {
      reserveAiGeneration(s.h.db, tampered, s.siteId);
    } catch (error) {
      denied = error;
    }
    expect(denied).toBeInstanceOf(MarketError);
    expect((denied as MarketError).code).toBe("AI_GENERATION_NOT_AUTHORIZED");
  } finally {
    if (original === undefined) delete process.env.ISYMARKET_NIM_API_KEY;
    else process.env.ISYMARKET_NIM_API_KEY = original;
    s.h.db.close();
  }
});

test("generation reservations atomically enforce concurrency and cumulative spend", async () => {
  const s = await store();
  const { principal } = await mintGenerationAgent(s, { generations: 2, objects: 2 });
  const first = reserveAiGeneration(s.h.db, principal, s.siteId);
  let concurrent: unknown;
  try {
    reserveAiGeneration(s.h.db, principal, s.siteId);
  } catch (error) {
    concurrent = error;
  }
  expect((concurrent as MarketError).code).toBe("AI_GENERATION_QUOTA");
  releaseAiGeneration(s.h.db, principal, first);

  const second = reserveAiGeneration(s.h.db, principal, s.siteId);
  releaseAiGeneration(s.h.db, principal, second);
  let exhausted: unknown;
  try {
    reserveAiGeneration(s.h.db, principal, s.siteId);
  } catch (error) {
    exhausted = error;
  }
  expect((exhausted as MarketError).code).toBe("AI_GENERATION_QUOTA");
  expect((s.h.db.query("SELECT used_generations, used_spend_microusd FROM ai_generation_grants").get() as any)).toEqual({
    used_generations: 2,
    used_spend_microusd: 2 * FLUX_CALL_BUDGET_MICROUSD,
  });
  s.h.db.close();
});

test("authorized generation persists one accounted image while ordinary uploads still work", async () => {
  const s = await store();
  const { principal } = await mintGenerationAgent(s);
  const original = process.env.ISYMARKET_NIM_API_KEY;
  process.env.ISYMARKET_NIM_API_KEY = "fixture-key";
  let providerCalls = 0;
  try {
    await runStudioOrchestrator(s.h.db, principal, s.siteId, {
      goal: "prepare a product storefront with one hero image",
      max_flux_images: 1,
      fetchImpl: (async () => {
        providerCalls++;
        return Response.json({ artifacts: [{ base64: FLUX_BASE64 }] });
      }) as unknown as typeof fetch,
    });
    expect(providerCalls).toBe(1);
    expect((s.h.db.query("SELECT count(*) AS n FROM ai_generation_media").get() as { n: number }).n).toBe(1);
    expect((s.h.db.query("SELECT count(*) AS n FROM ai_generation_leases").get() as { n: number }).n).toBe(0);

    await runStudioOrchestrator(s.h.db, principal, s.siteId, {
      goal: "prepare another hero option",
      max_flux_images: 1,
      fetchImpl: (async () => {
        providerCalls++;
        return Response.json({ artifacts: [{ base64: FLUX_BASE64 }] });
      }) as unknown as typeof fetch,
    });
    expect(providerCalls).toBe(1);

    const human = authenticate(s.h.db, "Bearer " + s.merchant.token);
    const uploaded = uploadSiteMedia(s.h.db, human, s.siteId, {
      bytes: new Uint8Array(Buffer.from(PNG_BASE64, "base64")),
      filename: "merchant.png",
      declaredMime: "image/png",
    });
    expect(uploaded.url).toContain("/media/");
    expect((s.h.db.query("SELECT count(*) AS n FROM site_media").get() as { n: number }).n).toBe(2);
    expect((s.h.db.query("SELECT count(*) AS n FROM ai_generation_media").get() as { n: number }).n).toBe(1);
  } finally {
    if (original === undefined) delete process.env.ISYMARKET_NIM_API_KEY;
    else process.env.ISYMARKET_NIM_API_KEY = original;
    s.h.db.close();
  }
});

test("shared media quota rejects direct upload without a partial insert", async () => {
  const s = await store();
  const human = authenticate(s.h.db, "Bearer " + s.merchant.token);
  const at = new Date().toISOString();
  for (let i = 0; i < 100; i++) {
    s.h.db
      .query(
        `INSERT INTO site_media (id, site_id, filename, role, mime, bytes, sha256, content, uploaded_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(`med_${String(i).padStart(26, "0")}`, s.siteId, `${i}.png`, "product", "image/png", 1, `fixture-${i}`, new Uint8Array([i]), human.userId, at);
  }
  let denied: unknown;
  try {
    uploadSiteMedia(s.h.db, human, s.siteId, {
      bytes: new Uint8Array(Buffer.from(PNG_BASE64, "base64")),
      declaredMime: "image/png",
    });
  } catch (error) {
    denied = error;
  }
  expect((denied as MarketError).code).toBe("SITE_MEDIA_QUOTA");
  expect((s.h.db.query("SELECT count(*) AS n FROM site_media").get() as { n: number }).n).toBe(100);
  s.h.db.close();
});
