import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness } from "./helpers";

/*
 * Hackatón §4+§8 (brief V2): notificaciones persistentes «¡Te están tocando!» y sonidos.
 *   - La solicitud nace PENDING; ABRIRLA (marcar read) NO la resuelve.
 *   - Se resuelve sólo cuando el comerciante RESPONDE (propone tiempo) o la solicitud muere
 *     (rechazo, cancelación, expiración del pedido, pago confirmado).
 *   - SALE_CONFIRMED («¡Cayó la lana!») existe UNA vez por venta aunque el webhook llegue dos veces.
 *   - NOT_CONCLUDED («¡Chin! …») nace del rechazo del comprador, sin movimiento de dinero.
 * `bun test tests/notifications.test.ts`
 */

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  const h = harness(cfg, { publicUrl: "https://market.example" });
  return { h, pey, cfg };
}

const SPEC = {
  name: "Tortas Don Chucho",
  tagline: "Tortas cubanas",
  about: "Desde 1985.",
  theme: "clean-commerce",
  accent: "#B3261E",
  contact: { whatsapp: "5512345678", email: "chucho@example.mx", address: "Av. 3 #45" },
  faq: [],
};
const PRODUCTS = [{ sku: "TORTA", name: "Torta cubana", price_cents: 4500, category: "Comida" }];

async function store(env: ReturnType<typeof setup>) {
  const merchant = await env.h.user("chucho" + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Don Chucho", capabilities: ["comida"] });
  const slug = "tortas-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  await merchant.call("POST", `/v1/sites/${site.json.id}/products`, { products: PRODUCTS });
  expect((await merchant.call("POST", `/v1/sites/${site.json.id}/publish`)).status).toBe(201);
  env.cfg.accountOwnerHandle = (env.h.db.query("SELECT handle FROM users WHERE id = ?").get(merchant.id) as { handle: string }).handle;
  return { merchant, siteId: site.json.id as string, slug };
}

const buyerCall = (env: ReturnType<typeof setup>, method: string, path: string, token?: string, body?: unknown) =>
  env.h.anon.call(method, path, body, token ? { "x-order-token": token } : {});

async function order(env: ReturnType<typeof setup>, slug: string) {
  const o = await env.h.anon.call("POST", `/v1/public/stores/${slug}/orders`, { items: [{ sku: "TORTA", qty: 2 }] });
  expect(o.status).toBe(201);
  return { id: o.json.order.id as string, token: o.json.order_token as string };
}

async function payAndConfirm(env: ReturnType<typeof setup>, id: string, token: string) {
  const p = await buyerCall(env, "POST", `/v1/orders/${id}/pay`, token, { method: "QR" });
  expect(p.status).toBe(201);
  const qrId = (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE id = ?").get(p.json.payment.id) as { pey_qr_id: string }).pey_qr_id;
  const hook = env.pey.payQr(qrId, SECRET);
  return env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body }));
}

async function notifsOf(env: ReturnType<typeof setup>, s: Awaited<ReturnType<typeof store>>, kind: string) {
  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  return list.json.notifications.filter((n: any) => n.kind === kind);
}

test("la solicitud nace PENDING «¡Te están tocando!» y leerla NO la resuelve", async () => {
  const env = setup();
  const s = await store(env);
  const o = await order(env, s.slug);
  const reqs = await notifsOf(env, s, "ORDER_REQUEST");
  expect(reqs.length).toBe(1);
  expect(reqs[0].title).toBe("¡Te están tocando!");
  expect(reqs[0].status).toBe("PENDING");
  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  expect(list.json.pending_requests).toBe(1);
  // §4: abrir la notificación (marcar read) es sólo visual — sigue PENDING
  const read = await s.merchant.call("POST", `/v1/sites/${s.siteId}/notifications/${reqs[0].id}/read`);
  expect(read.status).toBe(201);
  expect(read.json.status).toBe("PENDING");
  const after = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  expect(after.json.notifications.find((n: any) => n.id === reqs[0].id).status).toBe("PENDING");
  expect(after.json.notifications.find((n: any) => n.id === reqs[0].id).read_at).toBeTruthy();
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("responder con tiempo RESUELVE la campana; rechazar produce NOT_CONCLUDED sin dinero", async () => {
  const env = setup();
  const s = await store(env);
  await s.merchant.call("POST", `/v1/sites/${s.siteId}/negotiation`, { negotiation_required: true });
  const o = await order(env, s.slug);
  await s.merchant.call("POST", `/v1/orders/${o.id}/propose-time`, { prep_minutes: 20 });
  const afterPropose = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  expect(afterPropose.json.pending_requests).toBe(0); // el sonido 01 se detiene
  const rej = await buyerCall(env, "POST", `/v1/orders/${o.id}/answer`, o.token, { accept: false });
  expect(rej.status).toBe(201);
  const nopes = await notifsOf(env, s, "NOT_CONCLUDED");
  expect(nopes.length).toBe(1);
  expect(nopes[0].title).toContain("Chin");
  expect((env.h.db.query("SELECT COUNT(*) AS n FROM order_payments WHERE order_id = ?").get(o.id) as { n: number }).n).toBe(0);
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("pago confirmado produce SALE_CONFIRMED «¡Cayó la lana!» EXACTAMENTE una vez (webhook duplicado)", async () => {
  const env = setup();
  const s = await store(env);
  const o = await order(env, s.slug);
  const wh = await payAndConfirm(env, o.id, o.token);
  expect(wh.status).toBe(200);
  // un segundo cobro del mismo QR / reenvío del webhook NO crea una segunda notificación
  const qrId2 = (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE order_id = ? AND pey_qr_id IS NOT NULL").get(o.id) as { pey_qr_id: string }).pey_qr_id;
  const hook2 = env.pey.payQr(qrId2, SECRET);
  const wh2 = await env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook2.headers, body: hook2.body }));
  expect(wh2.status).toBe(200);
  const sales = await notifsOf(env, s, "SALE_CONFIRMED");
  expect(sales.length).toBe(1);
  expect(sales[0].title).toBe("¡Cayó la lana!");
  const reqs = await notifsOf(env, s, "ORDER_REQUEST");
  expect(reqs[0].status).toBe("RESOLVED");
  const orderView = await buyerCall(env, "GET", `/v1/orders/${o.id}`, o.token);
  expect(orderView.json.status).toBe("PAID");
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("cancelación y expiración del pedido también apagan la campana (sin rechazo del cliente)", async () => {
  const env = setup();
  const s = await store(env);
  // cancelación manual
  const a = await order(env, s.slug);
  await s.merchant.call("POST", `/v1/orders/${a.id}/cancel`);
  let list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  expect(list.json.pending_requests).toBe(0);
  // expiración de la retención: simulamos la ventana vencida
  const siteRow = env.h.db.query("SELECT id FROM sites WHERE slug = ?").get(s.slug) as { id: string };
  const b = await order(env, s.slug);
  env.h.db.query("UPDATE orders SET reservation_expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), b.id);
  // el barrido corre en el próximo pedido de la misma tienda
  await env.h.anon.call("POST", `/v1/public/stores/${s.slug}/orders`, { items: [{ sku: "TORTA", qty: 1 }] });
  list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/notifications`);
  expect(list.json.pending_requests).toBe(1); // sólo la solicitud nueva queda viva
  const reqs = await notifsOf(env, s, "ORDER_REQUEST");
  expect(reqs.find((n: any) => n.order_id === b.id).status).toBe("RESOLVED");
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("venta POS confirmada también registra «¡Cayó la lana!» (sonido 02 presencial) sin solicitud", async () => {
  const env = setup();
  const s = await store(env);
  const pos = await s.merchant.call("POST", `/v1/sites/${s.siteId}/pos-orders`, { items: [{ sku: "TORTA", qty: 1 }] });
  await s.merchant.call("POST", `/v1/orders/${pos.json.order.id}/pay`, { method: "QR" });
  const qrId = (env.h.db.query("SELECT pey_qr_id FROM order_payments WHERE order_id = ? AND pey_qr_id IS NOT NULL").get(pos.json.order.id) as { pey_qr_id: string }).pey_qr_id;
  const hook = env.pey.payQr(qrId, SECRET);
  await env.h.app(new Request("http://t/v1/webhooks/pey", { method: "POST", headers: hook.headers, body: hook.body }));
  const reqs = await notifsOf(env, s, "ORDER_REQUEST");
  expect(reqs.length).toBe(0); // el mostrador es cara a cara: nunca «te están tocando»
  const sales = await notifsOf(env, s, "SALE_CONFIRMED");
  expect(sales.length).toBe(1);
  expect(verifyChain(env.h.db).ok).toBe(true);
});

test("un usuario ajeno no lee ni marca notificaciones (404, no fuga de espera)", async () => {
  const env = setup();
  const s = await store(env);
  await order(env, s.slug);
  const other = await env.h.user("curioso" + Math.random().toString(36).slice(2, 6));
  expect((await other.call("GET", `/v1/sites/${s.siteId}/notifications`)).status).toBe(404);
  expect((await other.call("POST", `/v1/sites/${s.siteId}/notifications/ntf_x/read`)).status).toBe(404);
  expect(verifyChain(env.h.db).ok).toBe(true);
});
