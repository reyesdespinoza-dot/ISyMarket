import { expect, test } from "bun:test";
import { verifyChain } from "../src/core/audit";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import type { PaymentsConfig } from "../src/payments/payments";
import { harness, type Client } from "./helpers";

/*
  Mi clientela / libreta del fiado — compose mi-clientela-fiado-fidelizacion-v01 (P0, FASE 1).

  El fiado es un pedido POS con clienta: el saldo SIEMPRE se deriva de pedidos OPEN y nunca se
  escribe; contablemente no es ingreso cobrado hasta que existe un settlement verificado; y la
  libreta es del comercio: ninguna otra tienda puede ver a sus clientas.
*/

const SECRET = "whsec_" + Buffer.from("isymarket-test-secret-0123456789").toString("base64");

function setup() {
  const pey = new FixturePeyClient();
  const cfg: PaymentsConfig = { mode: "fixture", client: pey, webhookSecret: SECRET, accountOwnerHandle: null, platformAuthorized: false, qrExpirationS: 900 };
  return { h: harness(cfg), cfg, pey };
}

const SPEC = {
  name: "Abarrotes Don Pancho",
  tagline: "De todo, y fiado con confianza",
  about: "La tiendita de la esquina.",
  theme: "clean-commerce",
  accent: "#a64b2a",
  contact: { whatsapp: "5512345678", address: "Esquina 5" },
  faq: [],
};

const future = (days: number) => new Date(Date.now() + days * 86400_000).toISOString();

async function store(env: ReturnType<typeof setup>, handlePrefix = "pancho") {
  const merchant = await env.h.user(handlePrefix + Math.random().toString(36).slice(2, 8));
  const prov = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Don Pancho", capabilities: ["abarrotes"] });
  const slug = "abarrotes-" + Math.random().toString(36).slice(2, 8);
  const site = await merchant.call("POST", "/v1/sites", { provider_id: prov.json.id, slug, ...SPEC });
  expect(site.status).toBe(201);
  return { merchant, siteId: site.json.id as string, slug, providerId: prov.json.id as string };
}

/** Fiado: POS order posted to a customer's tab. */
async function fiado(merchant: Client, siteId: string, customerId: string | null, amountCents: number, opts: { due?: string; concept?: string } = {}) {
  const o = await merchant.call("POST", `/v1/sites/${siteId}/pos-orders`, {
    amount_cents: amountCents,
    concept: opts.concept ?? "Fiado",
    ...(customerId ? { customer_id: customerId } : {}),
    ...(opts.due ? { due_at: opts.due } : {}),
  });
  expect(o.status).toBe(201);
  return o.json.order;
}

test("la libreta: 125 + 85 = 210 anotados a la clienta, derivados de pedidos", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita", contact: "55 1234 5678", note: "Vecina de la 5" });
  expect(c.status).toBe(201);
  expect(c.json.id).toMatch(/^cus_/);
  expect(c.json.outstanding_cents).toBe(0);
  const chonita = c.json.id as string;

  await fiado(s.merchant, s.siteId, chonita, 12500, { due: future(3), concept: "Despensa" });
  await fiado(s.merchant, s.siteId, chonita, 8500, { concept: "Pan y leche" });

  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers`);
  expect(list.status).toBe(200);
  expect(list.json.customers).toHaveLength(1);
  expect(list.json.customers[0].outstanding_cents).toBe(21000); // 125 + 85 MXN
  expect(list.json.customers[0].open_orders).toBe(2);
  expect(list.json.customers[0].next_due_at).toBeTruthy();

  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.status).toBe(200);
  expect(detail.json.outstanding_cents).toBe(21000);
  expect(detail.json.orders).toHaveLength(2);
  expect(detail.json.orders.map((o: any) => o.total_cents).sort((a: number, b: number) => b - a)).toEqual([12500, 8500]);
});

test("fiado no es ingreso cobrado: el libro lo dice sin mover nada", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  await fiado(s.merchant, s.siteId, chonita, 9000);

  const sum = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/summary`);
  expect(sum.status).toBe(200);
  expect(sum.json.metrics.ordered_cents).toBe(9000);
  expect(sum.json.metrics.collected_confirmed_cents).toBe(0);
  expect(sum.json.metrics.collected_simulated_cents).toBe(0);
  expect(sum.json.metrics.receivable_cents).toBe(9000);

  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("cancelar el fiado limpia la libreta, no la historia", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  const o1 = await fiado(s.merchant, s.siteId, chonita, 12500, { concept: "Despensa" });
  await fiado(s.merchant, s.siteId, chonita, 8500, { concept: "Pan" });

  const cancel = await s.merchant.call("POST", `/v1/orders/${o1.id}/cancel`, { reason: "Chonita pagó en efectivo en el momento" });
  // cancelar responde 201: la reversión contable es una entrada nueva del libro
  expect(cancel.status).toBe(201);

  const detail = await s.merchant.call("GET", `/v1/sites/${s.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(8500);
  expect(detail.json.open_orders).toBe(1);
  expect(detail.json.orders).toHaveLength(2); // el historial conserva el pedido cancelado
  expect(detail.json.orders.find((o: any) => o.id === o1.id).status).toBe("CANCELLED");

  const rec = await s.merchant.call("GET", `/v1/sites/${s.siteId}/accounting/reconcile`);
  expect(rec.json.ok).toBe(true);
  expect(rec.json.ar_mismatch_cents).toBe(0);
});

test("la libreta es del comercio: la clienta ajena no existe para nadie más", async () => {
  const env = setup();
  const a = await store(env, "pancho");
  const b = await store(env, "otra");
  const c = await a.merchant.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Chonita" });
  const chonita = c.json.id as string;
  await fiado(a.merchant, a.siteId, chonita, 12500);

  // la tienda ajena no la ve ni la lista (404 uniforme; no filtra existencia)
  const cross = await b.merchant.call("GET", `/v1/sites/${b.siteId}/customers/${chonita}`);
  expect(cross.status).toBe(404);
  const mine = await b.merchant.call("GET", `/v1/sites/${b.siteId}/customers`);
  expect(mine.json.customers).toHaveLength(0);

  // anotar en OTRA tienda a la clienta de la primera es un error de esa tienda
  const steal = await b.merchant.call("POST", `/v1/sites/${b.siteId}/pos-orders`, { amount_cents: 100, concept: "Fiado", customer_id: chonita });
  expect(steal.status).toBe(400);

  // la tienda del otro comercio no acepta altas de terceros ni de anónimos
  const foreignCreate = await b.merchant.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Infiltrado" });
  expect(foreignCreate.status).toBe(404);
  const anonCreate = await env.h.anon.call("POST", `/v1/sites/${a.siteId}/customers`, { display_name: "Anónimo" });
  expect(anonCreate.status).toBe(401);

  // y las cifras originales quedan intactas
  const detail = await a.merchant.call("GET", `/v1/sites/${a.siteId}/customers/${chonita}`);
  expect(detail.json.outstanding_cents).toBe(12500);
});

test("un POS sin clienta sigue siendo una venta de mostrador normal", async () => {
  const env = setup();
  const s = await store(env);
  const o = await fiado(s.merchant, s.siteId, null, 5000, { concept: "Venta contado" });
  expect(o.customer_id).toBeNull();
  expect(o.due_at).toBeNull();
  const list = await s.merchant.call("GET", `/v1/sites/${s.siteId}/orders`);
  expect(list.json[0].customer_id).toBeNull();
});

test("la clienta queda en la bitácora y la cadena sigue verificando", async () => {
  const env = setup();
  const s = await store(env);
  const c = await s.merchant.call("POST", `/v1/sites/${s.siteId}/customers`, { display_name: "  Chonita  ", note: "  vecina  " });
  expect(c.json.display_name).toBe("Chonita");
  const o = await fiado(s.merchant, s.siteId, c.json.id, 12500, { due: future(1) });

  const ev = env.h.db
    .query("SELECT data FROM events WHERE entity = 'order' AND entity_id = ? AND type = 'order.created'")
    .get(o.id) as { data: string };
  const data = JSON.parse(ev.data);
  expect(data.customer_id).toBe(c.json.id);
  expect(data.due_at).toBeTruthy();

  const created = env.h.db
    .query("SELECT data FROM events WHERE type = 'customer.created' AND entity_id = ?")
    .get(c.json.id) as { data: string };
  expect(JSON.parse(created.data).site_id).toBe(s.siteId);

  const chain = verifyChain(env.h.db);
  expect(chain.ok).toBe(true);
});
