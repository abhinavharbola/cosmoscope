import test from "node:test";
import * as Astronomy from "astronomy-engine";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildHash } from "../src/hash.js";
import { injectProxy } from "../tools/inject-proxy.mjs";
import { tdbJdToUtMs, QUANTIZATION_AU } from "../tools/missions-lib.mjs";
import { createSolarFinder } from "../src/eclipses.js";
import { TOURS } from "../src/tours.js";
import { MOMENTS } from "../src/data.js";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("hash keeps colons readable in the time stamp", () => {
  const h = buildHash("Earth", 30, Date.UTC(2024, 3, 8, 18, 17, 16), Date.UTC(2026, 0, 1));
  assert.ok(!h.includes("%3A"), h);
});

test("proxy injection replaces the direct NASA origin in connect-src", () => {
  const out = injectProxy(html, "https://p.example/api");
  const connect = out.match(/connect-src [^;"]*/)[0];
  assert.ok(connect.includes("https://p.example"));
  assert.ok(!connect.includes("api.nasa.gov"));
});

test("the page allows images only from self, data and the APOD host", () => {
  const img = html.match(/img-src [^;"]*/)[0];
  assert.equal(img, "img-src 'self' data: https://apod.nasa.gov");
});

test("the api key field has an accessible name", () => {
  assert.match(html, /<input id="api-key" aria-label="NASA API key"/);
});

test("TDB epochs convert to UT by the TT minus UT difference", () => {
  const ut = Date.UTC(2026, 10, 1);
  const t = Astronomy.MakeTime(new Date(ut));
  const deltaMs = (t.tt - t.ut) * 86400000;
  assert.ok(deltaMs > 60000 && deltaMs < 90000, String(deltaMs));
  const jd = (ut + deltaMs) / 86400000 + 2440587.5;
  const back = tdbJdToUtMs(jd);
  assert.ok(Math.abs(back - ut) < 50, String(back - ut));
  assert.ok(QUANTIZATION_AU > 8e-7 && QUANTIZATION_AU < 9e-7);
});

test("separate eclipse finders do not invalidate each other", () => {
  const a = createSolarFinder();
  const b = createSolarFinder();
  const ms = Date.UTC(2026, 0, 1);
  const x = a(ms);
  const y = b(ms - 3 * 3600000);
  assert.ok(x && y);
  assert.equal(a(ms), x);
});

test("the planets tour blurb matches its stops", () => {
  const tour = TOURS.find((t) => t.id === "planets");
  assert.ok(tour);
  assert.equal(tour.steps.length, 10);
  assert.ok(!/Sun to Pluto/.test(tour.blurb));
  assert.ok(!tour.steps.some((s) => s.focus === "Sun"));
});

test("a moment that needs a mission names a mission id from the source list", () => {
  const ids = JSON.parse(readFileSync(new URL("../tools/missions-sources.json", import.meta.url), "utf8")).objects.map((o) => o.id);
  for (const m of MOMENTS.filter((x) => x.needs)) assert.ok(ids.includes(m.needs), m.needs);
});

test("mission sources keep Apophis tight enough for its 2029 flyby", () => {
  const cfg = JSON.parse(readFileSync(new URL("../tools/missions-sources.json", import.meta.url), "utf8")).objects.find((o) => o.id === "Apophis");
  assert.ok(cfg.tolAU * 149597870.7 < 32000);
  assert.ok(Date.parse(cfg.from) < Date.UTC(2029, 3, 13) && Date.parse(cfg.to) > Date.UTC(2029, 3, 13));
});


