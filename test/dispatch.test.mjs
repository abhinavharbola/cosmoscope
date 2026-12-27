import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { setImmediate } from "node:timers/promises";

const payloads = {
  "/planetary/apod": {
    title: '"><img src=x onerror=alert(1)>',
    url: "javascript:alert(1)",
    media_type: "image",
    date: "2026-10-31",
    copyright: "<script>bad()</script>",
  },
  "/neo/rest/v1/feed": { near_earth_objects: {} },
  "/DONKI/FLR": [{ classType: "<b>X9</b>", peakTime: "2026-10-30T10:00Z" }],
};

const { window } = new JSDOM("", { url: "https://site.example/" });
Object.assign(globalThis, { window, document: window.document, location: window.location });
test.after(() => window.close());

function elements() {
  return {
    body: document.createElement("div"),
    badge: document.createElement("span"),
    key: document.createElement("input"),
    save: document.createElement("button"),
    toggle: document.createElement("button"),
    panel: Object.assign(document.createElement("aside"), { hidden: true }),
  };
}
let failing = false;
globalThis.fetch = async (u) => {
  if (failing) throw new Error("offline");
  const path = new URL(u).pathname;
  return new Response(JSON.stringify(payloads[path]), { status: 200, headers: { "content-type": "application/json" } });
};

const { createDispatch } = await import("../src/dispatch.js");

test("dispatch escapes feed content and neutralises unsafe urls", async () => {
  const els = elements();
  await createDispatch(els).load();
  const html = els.body.innerHTML;
  assert.ok(!html.includes("<img src=x"), html);
  assert.ok(!html.includes("<script>"), html);
  assert.ok(!html.includes("<b>X9"), html);
  assert.ok(!html.includes("javascript:"), html);
  assert.equal(els.badge.textContent, "0");
});

test("dispatch upgrades http image urls to https", async () => {
  payloads["/planetary/apod"] = { title: "T", url: "http://apod.example/a.jpg", media_type: "image", date: "2026-10-31" };
  const els = elements();
  await createDispatch(els).load();
  assert.ok(els.body.innerHTML.includes("https://apod.example/a.jpg"), els.body.innerHTML);
  assert.ok(!els.body.innerHTML.includes("http://apod.example"), els.body.innerHTML);
});

test("a failed first load is retried when the panel is reopened", async () => {
  const els = elements();
  createDispatch(els);
  failing = true;
  els.toggle.click();
  await setImmediate();
  assert.equal(els.body.querySelectorAll("button").length, 3);
  assert.equal(els.badge.textContent, "");
  failing = false;
  els.toggle.click();
  els.toggle.click();
  await setImmediate();
  assert.equal(els.badge.textContent, "0");
});
