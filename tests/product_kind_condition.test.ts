import { describe, expect, test } from "bun:test";
import { createApp } from "../src/api/server";
import { openDb } from "../src/core/db";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";

function setup() {
  const db = openDb(":memory:");
  const payments: PaymentsConfig = {
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "kc-secret",
    accountOwnerHandle: "danny", platformAuthorized: false, qrExpirationS: 600,
  };
  const app = createApp(db, { devSignup: true, payments });
  const call = async (method: string, path: string, body?: unknown, token?: string) => {
    const res = await app(new Request("http://t" + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    return { status: res.status, json: await res.json() as any };
  };
  return { db, call };
}

async function store(call: ReturnType<typeof setup>["call"], slug: string) {
  const u = (await call("POST", "/v1/users", { handle: "danny" })).json;
  const prov = (await call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tienda" }, u.token)).json;
  const site = (await call("POST", "/v1/sites", { provider_id: prov.id, slug, name: "Tienda" }, u.token)).json;
  return { token: u.token as string, siteId: site.id as string };
}

describe("producto/servicio y nuevo/usado", () => {
  test("se guardan, se publican en el snapshot y no cambian los productos que no los usan", async () => {
    const { db, call } = setup();
    const { token, siteId } = await store(call, "bazar-kc");
    const r = await call("POST", `/v1/sites/${siteId}/products`, { products: [
      { sku: "BICI", name: "Bicicleta", price_cents: 150000, condition: "USED" },
      { sku: "CORTE", name: "Corte de cabello", price_cents: 12000, kind: "SERVICE" },
      { sku: "CONCHA", name: "Concha", price_cents: 1500 },
      { sku: "TAZA", name: "Taza", price_cents: 9000, kind: "PRODUCT", condition: "NEW" },
    ] }, token);
    expect(r.status).toBe(201);
    const rows = db.query("SELECT sku, kind, condition FROM site_products WHERE site_id = ? ORDER BY position").all(siteId);
    expect(rows).toEqual([
      { sku: "BICI", kind: "PRODUCT", condition: "USED" },
      { sku: "CORTE", kind: "SERVICE", condition: null },
      { sku: "CONCHA", kind: "PRODUCT", condition: null },
      { sku: "TAZA", kind: "PRODUCT", condition: null },
    ]);
    expect((await call("POST", `/v1/sites/${siteId}/publish`, {}, token)).status).toBe(201);
    const pub = await call("GET", "/v1/public/stores/bazar-kc");
    expect(pub.status).toBe(200);
    const bySku = Object.fromEntries((pub.json.products as any[]).map((p) => [p.sku, p]));
    expect(bySku.BICI.condition).toBe("USED");
    expect(bySku.BICI.kind).toBeUndefined();
    expect(bySku.CORTE.kind).toBe("SERVICE");
    expect(bySku.CORTE.condition).toBeUndefined();
    // Defaults are omitted, so catalogs without these fields keep their exact snapshot shape.
    expect(Object.keys(bySku.CONCHA)).not.toContain("kind");
    expect(Object.keys(bySku.CONCHA)).not.toContain("condition");
    expect(Object.keys(bySku.TAZA)).not.toContain("condition");
  });

  test("valores inválidos y un servicio con condición se rechazan con 400", async () => {
    const { call } = setup();
    const { token, siteId } = await store(call, "bazar-bad");
    for (const bad of [
      { sku: "A", name: "A", price_cents: 100, kind: "RENTA" },
      { sku: "A", name: "A", price_cents: 100, condition: "SEMINUEVO" },
      { sku: "A", name: "A", price_cents: 100, kind: "SERVICE", condition: "USED" },
      { sku: "A", name: "A", price_cents: 100, kind: "SERVICE", condition: "NEW" },
    ]) {
      const r = await call("POST", `/v1/sites/${siteId}/products`, { products: [bad] }, token);
      expect(r.status).toBe(400);
    }
  });

  test("una tienda nueva se publica con el catálogo vacío", async () => {
    const { call } = setup();
    const { token, siteId } = await store(call, "vacia-kc");
    const pub = await call("POST", `/v1/sites/${siteId}/publish`, {}, token);
    expect(pub.status).toBe(201);
    const store_ = await call("GET", "/v1/public/stores/vacia-kc");
    expect(store_.status).toBe(200);
    expect(store_.json.products).toEqual([]);
  });
});
