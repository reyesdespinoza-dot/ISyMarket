import { expect, test } from "bun:test";
import { chromium } from "playwright-core";
import { FixturePeyClient } from "../src/payments/fixture_pey";
import { harness } from "./helpers";

test("el comprador recibe y acepta una propuesta en la pestaña abierta antes de pedir QR", async () => {
  const h = harness({
    mode: "fixture", client: new FixturePeyClient(), webhookSecret: "whsec_" + Buffer.from("isymarket-test-secret-acuerdo").toString("base64"),
    accountOwnerHandle: "tostadas", platformAuthorized: false, qrExpirationS: 900,
  }, { webDir: `${import.meta.dir}/../src/web` });
  const merchant = await h.user("tostadas");
  const provider = await merchant.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Tostadas" });
  const site = await merchant.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "tostadas-local", name: "Tostadas" });
  const base = `/v1/sites/${site.json.id}`;
  await merchant.call("POST", base + "/products", { products: [{ sku: "TOSTADA", name: "Tostada", price_cents: 1500 }] });
  await merchant.call("POST", base + "/publish", {});
  await merchant.call("POST", base + "/negotiation", { negotiation_required: true });
  const { json: { order, order_token } } = await h.anon.call("POST", "/v1/public/stores/tostadas-local/orders", { items: [{ sku: "TOSTADA", qty: 1 }] });
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: h.app });
  const browser = await chromium.launch({ executablePath: process.env.CHROME || "/usr/bin/google-chrome" });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(10_000);
    await page.addInitScript(({ id, token }) => localStorage.setItem("ism.order." + id, token), { id: order.id, token: order_token });
    await page.goto(new URL("/pedido/" + order.id, server.url).href);
    await page.getByText("Pide. Acuerda. Paga. Recoge.").waitFor();
    const pay = page.getByRole("button", { name: /Pagar con CoDi/ });
    expect(await pay.count()).toBe(0);
    await merchant.call("POST", `/v1/orders/${order.id}/propose-time`, { prep_minutes: 20 });
    await page.getByRole("button", { name: /Sí, me espero 20 minutos/ }).click();
    await pay.click();
    await page.locator("img.qr").waitFor();
    const result = await merchant.call("GET", "/v1/orders/" + order.id);
    expect(result.json.negotiation.status).toBe("ACCEPTED");
    expect(result.json.payment.amount_cents).toBe(1500);
  } finally {
    await browser.close();
    server.stop(true);
    h.db.close();
  }
}, 30_000);
