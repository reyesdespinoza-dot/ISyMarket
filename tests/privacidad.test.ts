import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { harness } from "./helpers";

const webDir = `${import.meta.dir}/../src/web`;

test("aviso de privacidad: /privacidad sirve la página con CSP y enlaces desde las pantallas públicas", async () => {
  const h = harness(undefined, { webDir });
  for (const path of ["/privacidad", "/privacidad/", "/privacidad.html"]) {
    const res = await h.app(new Request(`http://local${path}`));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    const html = await res.text();
    expect(html).toContain("<h1>Aviso de privacidad</h1>");
  }
  const res = await h.app(new Request("http://local/privacidad"));
  expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
  // Lo que el aviso nombra como encargados debe seguir ahí: Pey y el proveedor de IA.
  const html = readFileSync(`${webDir}/privacidad.html`, "utf8");
  expect(html).toContain("<strong>Pey</strong>");
  expect(html).toContain("Proveedor de inteligencia artificial");
  expect(html).not.toMatch(/no se comparte/i);
  expect(readFileSync(`${webDir}/app.js`, "utf8")).toContain('href: "/privacidad"');
  for (const f of ["descubre.html", "tienda.html"]) expect(readFileSync(`${webDir}/${f}`, "utf8")).toContain('href="/privacidad"');
});
