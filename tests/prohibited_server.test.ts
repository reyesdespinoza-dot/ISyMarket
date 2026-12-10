import { expect, test } from "bun:test";
import { harness } from "./helpers";

// B3 (revisión PR #2): el candado no vive solo en el navegador. Un POST directo con un giro
// prohibido recibe 422 PROHIBITED_CATEGORY; el par legítimo equivalente pasa.
test("POST directo: giro prohibido rechazado, legítimo aceptado (sitio, productos, documento)", async () => {
  const h = harness();
  const u = await h.user("lupe" + Math.random().toString(36).slice(2, 7));
  const prov = (await u.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Lupe", capabilities: ["commerce"] })).json;

  const bad = await u.call("POST", "/v1/sites", { provider_id: prov.id, slug: "casa-feliz-x1", name: "Inmobiliaria Casa Feliz", tagline: "Venta de casas y departamentos" });
  expect(bad.status).toBe(422);
  expect(bad.json.error.code).toBe("PROHIBITED_CATEGORY");

  const ok = await u.call("POST", "/v1/sites", { provider_id: prov.id, slug: "limpieza-lupe-x1", name: "Limpieza Lupe", tagline: "Hago limpieza de casas y renta de mesas para fiestas" });
  expect(ok.status).toBe(201);

  const badSpec = await u.call("POST", `/v1/sites/${ok.json.id}/spec`, { name: "Limpieza Lupe", tagline: "Rento departamentos amueblados" });
  expect(badSpec.json.error?.code).toBe("PROHIBITED_CATEGORY");

  const badProd = await u.call("POST", `/v1/sites/${ok.json.id}/products`, { products: [{ sku: "P1", name: "Préstamos rápidos", price_cents: 100 }] });
  expect(badProd.status).toBe(422);
  expect(badProd.json.error.code).toBe("PROHIBITED_CATEGORY");
  const okProd = await u.call("POST", `/v1/sites/${ok.json.id}/products`, { products: [{ sku: "P1", name: "Limpieza de casa completa", price_cents: 50000 }] });
  expect(okProd.status).toBeLessThan(300);

  const doc = (await u.call("GET", `/v1/sites/${ok.json.id}/document`)).json;
  const badPatch = await u.call("POST", `/v1/sites/${ok.json.id}/document/patch`, { expected_revision: doc.revision, ops: [{ op: "node.set_text", node_id: "hero_main", field: "eyebrow", value: "Vendo mi carro 2020" }] });
  expect(badPatch.json.error?.code).toBe("PROHIBITED_CATEGORY");
});
