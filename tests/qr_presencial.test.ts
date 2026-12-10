import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness } from "./helpers";
import { encodeQR } from "../src/web/qr.js";

/*
 * Hackatón §6 «Cobrar con CoDi» (brief V2): QR presencial A (por producto) y B
 * (establecimiento). Decisión de modalidad documentada: la API Pey SOLO genera QR por
 * operación con importe fijo (expiración 360–900 s); no existe QR CoDi reutilizable de
 * establecimiento. Por eso los QR A/B codifican la URL REAL de la tienda publicada
 * (con `?sku=` el carrito va precargado) y el cobro ocurre cuando el cliente paga en
 * pantalla: Pey emite ahí el QR CoDi con el importe exacto. Escanear NO cobra nada y NO
 * marca pagos. `bun test tests/qr_presencial.test.ts`
 */

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  const h = harness(cfg, { publicUrl: "https://market.example" });
  return { h, pey, cfg };
}

const SPEC = {
  name: "Pollería El Norma",
  tagline: "Pollo rostizado",
  about: "Desde la colonia.",
  theme: "clean-commerce",
  accent: "#B3261E",
  contact: { whatsapp: "5512345678", email: "norma@example.mx", address: "Calle 12 #7" },
  faq: [],
};
const PRODUCTS = [{ sku: "POLLO", name: "Pollo rostizado", price_cents: 12000, category: "Comida" }];

async function store(env: ReturnType<typeof setup>) {
  const merchant = await env.h.user("norma" + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Doña Norma", capabilities: ["comida"] });
  const slug = "polleria-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: PRODUCTS });
  expect((await merchant.call("POST", `/v1/sites/${site.json.id}/publish`)).status).toBe(201);
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug };
}

const buyer = (env: ReturnType<typeof setup>, method: string, path: string, token: string, body?: unknown) =>
  env.h.anon.call(method, path, body ?? undefined, { "x-order-token": token });

test("§6: el encoder de QR vendorizado (paulmillr/qr) genera matrices y SVG válidos para URLs de tienda", () => {
  const url = "https://market.example/tienda/polleria-norma?sku=POLLO";
  const raw = encodeQR(url, "raw", { ecc: "medium" });
  expect(Array.isArray(raw)).toBe(true);
  const w = raw.length;
  expect(w).toBeGreaterThanOrEqual(21); // versión 1 mínima + borde
  for (const row of raw) expect(row.length).toBe(w);
  // módulos reales presentes: no es un cuadro vacío
  const dark = raw.reduce((t, row) => t + row.filter(Boolean).length, 0);
  expect(dark).toBeGreaterThan(w * w * 0.3);
  const svg = encodeQR(url, "svg");
  expect(svg.startsWith("<svg")).toBe(true);
  expect(svg).toContain("<rect");
});

test("§6: el servidor sirve /qr.js como estático plano y la página de pedido abre en /tienda/:slug", async () => {
  const env = setup();
  const h2 = harness(undefined, { webDir: "src/web" });
  const js = await h2.app(new Request("http://t/qr.js"));
  expect(js.status).toBe(200);
  const text = await js.text();
  expect(text.length).toBeGreaterThan(10_000); // bundle completo, no cortado
  expect(text).toContain("encodeQR");
  expect(js.headers.get("x-content-type-options")).toBe("nosniff");
  const page = await h2.app(new Request("http://t/tienda/polleria-demo"));
  expect(page.status).toBe(200);
  expect((await page.text())).toContain("tienda.js");
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("§6: el flujo real — escanear no cobra; el QR CoDi se genera POR OPERACIÓN al pagar", async () => {
  const env = setup();
  const s = await store(env);
  // El cliente escaneó el QR (B) de la tienda o el (A) del producto (?sku=POLLO precarga el
  // carrito); en servidor eso es un GET al catálogo, que NO crea pedidos ni cobros:
  const cat = await env.h.anon.call("GET", `/v1/public/stores/${s.slug}`);
  expect(cat.status).toBe(200);
  expect((env.h.db.query("SELECT COUNT(*) c FROM orders").get() as { c: number }).c).toBe(0);
  expect((env.h.db.query("SELECT COUNT(*) c FROM payment_requests").get() as { c: number }).c).toBe(0);
  // El carrito precargado se confirma como pedido — todavía sin cobro:
  const o = await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "POLLO", qty: 1 }] });
  expect(o.status).toBe(201);
  const id = o.json.order.id as string, token = o.json.order_token as string;
  const before = await buyer(env, "GET", `/v1/orders/${id}`, token);
  expect(before.json.payment ?? null).toBeNull();
  expect(before.json.total_cents).toBe(12000);
  // Al pagar, Pey emite el QR CoDi CON EL IMPORTE EXACTO, uno por operación:
  const pay = await buyer(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(pay.status).toBe(201);
  expect(pay.json.payment.amount_cents).toBe(12000);
  const reqs = env.h.db.query("SELECT COUNT(*) c FROM order_payments WHERE order_id = ?").get(id) as { c: number };
  expect(reqs.c).toBe(1); // un solo cobro por pedido; escanear no generó ninguno extra
  expect(verifyChain(env.h.db).ok).toBe(true);
});
