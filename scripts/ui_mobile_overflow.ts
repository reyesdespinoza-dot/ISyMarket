// Mobile horizontal-overflow gate: opens the landing (and main nav views) at phone widths
// and fails if the document is wider than the viewport. Lists the offending elements.
//   bun run scripts/ui_mobile_overflow.ts [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { openDb } from "../src/core/db";
import { createApp } from "../src/api/server";
import { FixtureSiteModel } from "../src/commerce/assistant";

const out = process.argv[2] ?? join(import.meta.dir, "../evidence/ui_mobile_overflow");
mkdirSync(out, { recursive: true });
const db = openDb(":memory:");
const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: createApp(db, { devSignup: true, siteModel: new FixtureSiteModel(), webDir: join(import.meta.dir, "../src/web") }) });
const base = `http://127.0.0.1:${server.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", headless: true });
const report: Record<string, unknown> = {};
let failed = false;
try {
  for (const [name, path] of [["landing", "/"], ["privacidad", "/privacidad"]] as const)
  for (const width of [320, 360, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(base + path);
    await page.waitForLoadState("networkidle");
    const r = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth;
      const sw = document.documentElement.scrollWidth;
      const off: string[] = [];
      for (const el of Array.from(document.querySelectorAll("body *"))) {
        const b = (el as HTMLElement).getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        let clipped = false;
        for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
          const ox = getComputedStyle(a).overflowX;
          if (ox !== "visible") { clipped = true; break; }
        }
        if (clipped) continue;
        if (b.right > vw + 0.5 || b.left < -0.5) {
          const h = el as HTMLElement;
          const id = h.tagName.toLowerCase() + (h.id ? "#" + h.id : "") + (h.className && typeof h.className === "string" ? "." + h.className.trim().split(/\s+/).join(".") : "");
          off.push(`${id} [${Math.round(b.left)}..${Math.round(b.right)}] ${(h.textContent ?? "").trim().slice(0, 40)}`);
        }
      }
      return { vw, sw, off: off.slice(0, 25) };
    });
    report[name === "landing" ? `w${width}` : `${name}_w${width}`] = r;
    if (r.sw > r.vw) failed = true;
    // Scroll through so scroll-reveal sections render before the full-page capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${name}_${width}.png`), fullPage: true });
    await ctx.close();
  }
} finally {
  await browser.close();
  server.stop(true);
}
writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log(failed ? "FAIL: horizontal overflow" : "PASS: no horizontal overflow");
process.exit(failed ? 1 : 0);
