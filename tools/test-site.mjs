import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import config from "../playwright.config.mjs";
import { server } from "../test/browser/serve.mjs";
import { bootDone, installStubs, watch } from "../test/browser/harness.mjs";
import { injectProxy } from "./inject-proxy.mjs";

const html = await readFile(new URL("../_site/index.html", import.meta.url), "utf8");
const proxy = html.match(/name="nasa-proxy" content="([^"]*)"/)?.[1] || "";
const direct = "https://api.nasa.gov";
const mock = "https://worker.example";
const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const browser = await chromium.launch(config.use.launchOptions);
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const root = "http://127.0.0.1:" + server.address().port + "/_site/";
  for (const published of [true, false]) {
    const page = await browser.newPage({ viewport: config.use.viewport, reducedMotion: "reduce" });
    const issues = watch(page);
    const calls = [];
    const endpoint = published ? proxy || direct : proxy ? direct : mock;
    const origin = new URL(endpoint).origin;
    await page.route("https://**", (route) => route.abort());
    await installStubs(page, origin, calls);
    if (!published) {
      const body = proxy ? source : injectProxy(source, mock);
      await page.route(root, (route) => route.fulfill({ contentType: "text/html", body }));
    }
    await page.goto(root);
    await bootDone(page);
    assert.equal(await page.locator("#fatal").isVisible(), false);
    await page.locator("#dispatch-toggle").click();
    await page.locator("#dispatch-body").getByText("Fixture picture").waitFor();
    await page.waitForFunction(() => !document.querySelector("#dispatch-body").textContent.includes("Loading"));
    assert.equal(await page.locator("#api-key").isVisible(), endpoint === direct);
    assert.equal(new Set(calls).size, 3);
    assert.equal(await page.locator("#dispatch-body button").count(), 0);
    assert.deepEqual(issues, []);
    console.log(published ? "Assembled site passed" : "Alternate feed mode passed", origin);
    await page.close();
  }
} finally {
  server.close();
  await browser.close();
}
