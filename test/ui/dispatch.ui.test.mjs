import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { setImmediate } from "node:timers/promises";

const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const { window } = new JSDOM(html, { url: "https://example.test/" });
Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, location: window.location });
const { createDispatch } = await import("../../src/dispatch.js");
const { clearCache } = await import("../../src/nasa.js");
const el = (id) => document.getElementById(id);
const toggle = el("dispatch-toggle");
const body = el("dispatch-body");
const dispatch = createDispatch({
  body, toggle, key: el("api-key"), save: el("api-save"), panel: el("dispatch"), badge: el("dispatch-badge"),
});
const picture = { title: "Sample sky", url: "https://example.test/sky", media_type: "video" };
const reply = (url) => Response.json(url.includes("apod") ? picture : url.includes("neo") ? { near_earth_objects: {} } : []);

test.after(() => window.close());
test.beforeEach(() => {
  clearCache();
  el("dispatch").hidden = true;
});

test("each feed renders independently and malformed flare data is retriable", async () => {
  let finish;
  globalThis.fetch = (url, { signal }) => {
    assert.ok(signal instanceof AbortSignal);
    if (url.includes("neo")) return new Promise((resolve) => { finish = () => resolve(reply(url)); });
    return url.includes("FLR") ? Response.json({}) : reply(url);
  };
  const loaded = dispatch.load();
  await setImmediate();
  assert.match(body.children[0].textContent, /Sample sky/);
  assert.match(body.children[1].textContent, /Loading/);
  assert.match(body.children[2].textContent, /Retry/);
  finish();
  await loaded;
  assert.doesNotMatch(body.textContent, /Loading/);
  globalThis.fetch = reply;
  body.querySelector("button").click();
  await setImmediate();
  assert.equal(body.querySelector("button"), null);
});

test("reopening after expiry shows dated offline results and retries after reconnect", async () => {
  let calls = 0;
  let online = true;
  globalThis.fetch = async (url) => {
    calls++;
    if (!online) throw new Error("offline");
    return reply(url);
  };
  const open = async () => {
    toggle.click();
    await setImmediate();
    toggle.click();
  };
  await open();
  await open();
  assert.equal(calls, 3);
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith("nasa_cache_"))) {
    const entry = JSON.parse(localStorage.getItem(key));
    entry.t -= 3700000;
    localStorage.setItem(key, JSON.stringify(entry));
  }
  online = false;
  await open();
  assert.equal(calls, 6);
  assert.match(body.textContent, /Cached · \d{4}-\d\d-\d\d/);
  assert.equal(body.querySelectorAll("button").length, 3);
  online = true;
  await open();
  assert.equal(calls, 9);
  assert.doesNotMatch(body.textContent, /Cached|Retry/);
});
