import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createServer, listen } from "../bin/serve.js";
import { findChrome } from "./find-chrome.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const chrome = findChrome();

test("UI renders the sample session with zero console errors and interactive controls work", { skip: !chrome && !process.env.CI ? "no Chrome found (set CHROME_PATH)" : false, timeout: 60000 }, async () => {
  const { chromium } = await import("playwright-core");
  const server = createServer(ROOT); const port = await listen(server);
  const browser = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("http://127.0.0.1:" + port + "/", { waitUntil: "networkidle" });
    await page.waitForSelector("#treemap .leaf");
    assert.ok((await page.locator("#treemap .leaf").count()) > 10);
    assert.match(await page.textContent("#stats"), /142k/);
    assert.match(await page.textContent("#finds"), /package-lock\.json/);
    // apply surgery
    await page.click("#applyall");
    assert.match(await page.textContent("#savings"), /−\d/);
    const after = await page.evaluate(() => window.__contextlens.view.surgery);
    assert.ok(after.saved / after.before > 0.6);
    // timeline scrub to compaction turn
    await page.keyboard.press("Escape");
    await page.keyboard.press("ArrowLeft");
    assert.match(await page.textContent("#tlmeta"), /Turn 11\//);
    // presets + search + palette
    await page.keyboard.press("2");
    await page.waitForFunction(() => window.__contextlens.S.session.format === "codex");
    await page.keyboard.press("3");
    await page.waitForFunction(() => window.__contextlens.S.session.format === "text");
    await page.fill("#q", "lock");
    assert.match(await page.textContent("#mapsub"), /match/);
    await page.keyboard.press("Control+k");
    assert.ok(await page.isVisible("dialog.palette[open]"));
    await page.keyboard.press("Escape");
    await page.click("#theme");
    assert.equal(await page.getAttribute("html", "data-theme"), "light");
    assert.match(await page.textContent("footer"), /Built by @qyyur/);
  } finally { await browser.close(); server.close(); }
  assert.deepEqual(errors, []);
});
