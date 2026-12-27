import test from "node:test";
import assert from "node:assert/strict";
import { sourcesOf, usableSources, unpinned, fitsTier } from "../tools/texture-lib.mjs";

const hash = (c) => c.repeat(64);

test("each source keeps its own checksum and duplicates are dropped", () => {
  const spec = { url: "https://a/x.jpg", sha256: hash("A"), fallbacks: ["https://b/x.jpg", { url: "https://c/x.jpg", sha256: hash("C") }, "https://a/x.jpg"] };
  assert.deepEqual(sourcesOf(spec), [
    { url: "https://a/x.jpg", sha256: hash("a") },
    { url: "https://b/x.jpg", sha256: null },
    { url: "https://c/x.jpg", sha256: hash("c") },
  ]);
});

test("require-sha keeps only pinned sources, so a pinned fallback can still succeed", () => {
  assert.equal(usableSources({ url: "https://a/x.jpg", sha256: "unverified" }, true).length, 0);
  const spec = { url: "https://a/x.jpg", fallbacks: [{ url: "https://c/x.jpg", sha256: hash("c") }, "https://b/x.jpg"] };
  assert.deepEqual(usableSources(spec, true).map((s) => s.url), ["https://c/x.jpg"]);
  assert.equal(usableSources(spec, false).length, 3);
});

test("unpinned lists only selected slots that have a URL and no pinned source", () => {
  const catalog = {
    Earth: { slots: { map: { url: "https://a", sha256: hash("a") }, lights: { url: "https://b" } } },
    Mars: { slots: { map: { url: null } } },
    Moon: { slots: { map: { url: "https://m" } } },
  };
  assert.deepEqual(unpinned(catalog, null), ["Earth lights", "Moon map"]);
  assert.deepEqual(unpinned(catalog, ["Earth"]), ["Earth lights"]);
});

test("a tier is built only when the source is at least as wide as the output", () => {
  assert.equal(fitsTier(2048, "2k"), true);
  assert.equal(fitsTier(2048, "4k"), false);
  assert.equal(fitsTier(3700, "4k"), false);
  assert.equal(fitsTier(5760, "8k"), false);
});
