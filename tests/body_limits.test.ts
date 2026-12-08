import { expect, test } from "bun:test";
import { MAX_REQUEST_BODY_BYTES } from "../src/api/server";
import { harness } from "./helpers";

function replaceBody(req: Request, body: ReadableStream<Uint8Array> | (() => never)): Request {
  return new Proxy(req, {
    get(target, prop) {
      if (prop === "body") return typeof body === "function" ? body() : body;
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

test("declared oversized JSON is rejected before its body is read", async () => {
  const h = harness();
  let bodyRead = false;
  const req = replaceBody(
    new Request("http://t/v1/users", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(512 * 1024 + 1) },
    }),
    () => {
      bodyRead = true;
      throw new Error("oversized body was read");
    },
  );

  const res = await h.app(req);
  expect(res.status).toBe(413);
  expect(bodyRead).toBe(false);
});

test("chunked oversized JSON is cancelled at the endpoint cap", async () => {
  const h = harness();
  let emitted = 0;
  let cancelled = false;
  const chunk = new Uint8Array(64 * 1024);
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      emitted += 1;
      if (emitted <= 20) controller.enqueue(chunk);
      else controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const req = replaceBody(
    new Request("http://t/v1/users", { method: "POST", headers: { "content-type": "application/json" } }),
    body,
  );

  const res = await h.app(req);
  expect(res.status).toBe(413);
  expect(cancelled).toBe(true);
  expect(emitted).toBeLessThan(20);
});

test("protected JSON authenticates before reading its body", async () => {
  const h = harness();
  let bodyRead = false;
  const req = replaceBody(
    new Request("http://t/v1/tasks", { method: "POST", headers: { "content-type": "application/json" } }),
    () => {
      bodyRead = true;
      throw new Error("unauthenticated body was read");
    },
  );

  const res = await h.app(req);
  expect(res.status).toBe(401);
  expect(bodyRead).toBe(false);
});

test("ordinary authenticated JSON remains accepted", async () => {
  const h = harness();
  const user = await h.user("bodylimits");
  const provider = await user.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Límites" });

  expect(provider.status).toBe(201);
  expect(provider.json.display_name).toBe("Límites");
  expect(MAX_REQUEST_BODY_BYTES).toBe(8 * 1024 * 1024);
});

test("ordinary multipart image upload remains accepted", async () => {
  const h = harness();
  const user = await h.user("multipartlimits");
  const provider = await user.call("POST", "/v1/providers", { kind: "HUMAN", display_name: "Fotos" });
  const site = await user.call("POST", "/v1/sites", { provider_id: provider.json.id, slug: "fotos-limits", name: "Fotos" });
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");
  const form = new FormData();
  form.set("file", new File([png], "pixel.png", { type: "image/png" }));
  form.set("role", "hero");

  const res = await h.app(
    new Request(`http://t/v1/sites/${site.json.id}/media`, {
      method: "POST",
      headers: { authorization: `Bearer ${user.token}` },
      body: form,
    }),
  );
  const uploaded = (await res.json()) as Record<string, unknown>;

  expect(res.status).toBe(201);
  expect(uploaded.filename).toBe("pixel.png");
  expect(uploaded.role).toBe("hero");
});
