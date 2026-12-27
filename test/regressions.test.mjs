import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as THREE from "three";
import sharp from "sharp";
import { buildHash, parseHash } from "../src/hash.js";
import { advanceClock, MAX_MS, MIN_MS } from "../src/timeutil.js";
import { bindSurface } from "../src/surfaces.js";
import { main } from "../tools/fetch-missions.mjs";
import { parseVectors, validateConfig } from "../tools/missions-lib.mjs";
import { validateSite } from "../tools/site.mjs";
import { fakeHorizons, testConfig, horizonsText } from "./missions-fixture.mjs";

async function scratch(t) {
  const dir = await mkdtemp(resolve(".case-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function textureProject(t) {
  const dir = await scratch(t);
  for (const folder of ["tools", "out/originals", "textures"]) await mkdir(dir + "/" + folder, { recursive: true });
  for (const file of ["fetch-textures.mjs", "texture-sources.json", "texture-lib.mjs", "atomic-write.mjs"]) {
    await copyFile("tools/" + file, dir + "/tools/" + file);
  }
  return dir;
}

test("manual conversion stages output until every slot succeeds", async (t) => {
  const dir = await textureProject(t);
  const map = dir + "/out/originals/Mars_map.jpg";
  const output = dir + "/textures/Mars/2k/map.jpg";
  await sharp({ create: { width: 2048, height: 1024, channels: 3, background: "red" } }).jpeg().toFile(map);
  await mkdir(dir + "/textures/Mars/2k", { recursive: true });
  await writeFile(output, "old map");
  const convert = () => spawnSync(process.execPath, ["tools/fetch-textures.mjs", "--only", "Mars"], {
    cwd: dir, encoding: "utf8", timeout: 15000,
  });
  assert.equal(convert().status, 1);
  assert.equal(await readFile(output, "utf8"), "old map");
  await copyFile(map, dir + "/out/originals/Mars_bump.jpg");
  const complete = convert();
  assert.equal(complete.status, 0, complete.stdout + complete.stderr);
  await mkdir(dir + "/data");
  await writeFile(dir + "/data/missions.json", '{"version":1,"objects":{}}');
  const root = pathToFileURL(dir + "/");
  assert.deepEqual((await validateSite(root, { maps: ["Mars"] })).maps, ["Mars"]);
  await sharp({ create: { width: 64, height: 32, channels: 3, background: "red" } }).jpeg().toFile(output);
  await assert.rejects(validateSite(root), /Wrong dimensions/);
});

test("strict texture fetching preserves manual originals and the previous manifest", async (t) => {
  const dir = await textureProject(t);
  const original = dir + "/out/originals/Mars_map.jpg";
  const manifest = dir + "/textures/manifest.json";
  await writeFile(original, "manual original");
  await writeFile(manifest, "previous release");
  const result = spawnSync(process.execPath, ["tools/fetch-textures.mjs", "--only", "Mars", "--require-sha"], {
    cwd: dir, encoding: "utf8", timeout: 15000,
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Original preserved/);
  assert.equal(await readFile(original, "utf8"), "manual original");
  assert.equal(await readFile(manifest, "utf8"), "previous release");
});

test("one provider failure leaves the mission catalog byte-for-byte intact", async (t) => {
  const dir = await scratch(t);
  const cfg = dir + "/config.json";
  const out = dir + "/missions.json";
  const previous = '{"version":1,"objects":{}}';
  await writeFile(out, previous);
  await writeFile(cfg, JSON.stringify({ objects: [testConfig(), testConfig({ id: "Other" })] }));
  const { fetchImpl, calls } = fakeHorizons("Mars");
  const fetch = (url) => calls.length ? new Response("no data", { status: 400 }) : fetchImpl(url);
  await assert.rejects(main(["--config", cfg, "--out", out], fetch), /Failed: Other\. Catalog unchanged/);
  assert.equal(await readFile(out, "utf8"), previous);
});

test("a release requiring maps or tracks rejects empty catalogs", async (t) => {
  const dir = await scratch(t);
  for (const folder of ["textures", "data"]) await mkdir(dir + "/" + folder);
  await writeFile(dir + "/textures/manifest.json", '{"version":2,"bodies":{}}');
  await writeFile(dir + "/data/missions.json", '{"version":1,"objects":{}}');
  const base = pathToFileURL(dir + "/");
  assert.deepEqual(await validateSite(base), { maps: [], missions: [] });
  await assert.rejects(validateSite(base, { maps: ["Earth"] }), /required 2k/);
  await assert.rejects(validateSite(base, { missions: ["Voyager1"] }), /invalid mission/);
});

test("blank coordinates, impossible dates and excess samples fail before publication", () => {
  const csv = horizonsText("Mars", Date.UTC(2025, 0, 1), 2, 86400000);
  const blank = csv.replace(/(A\.D\. [^,]+,)[^,]+,/, "$1 ,");
  assert.throws(() => parseVectors(blank), /unreadable/);
  for (const bad of [{ maxSamples: 4001 }, { from: "2019-02-29" }]) {
    assert.ok(validateConfig({ objects: [testConfig(bad)] }).length);
  }
  assert.equal(parseHash("#t=2025-02-29", () => true).ms, null);
});

test("a slow frame advances by the full elapsed time and preserves a paused timestamp", () => {
  const ms = Date.UTC(2026, 4, 1);
  const clock = { ms, scale: 3600, direction: 1 };
  assert.equal(advanceClock(clock, 1250, ms).ms, ms + 4500000);
  assert.equal(advanceClock({ ...clock, direction: -1 }, 1250, ms).ms, ms - 4500000);
  assert.deepEqual(advanceClock({ ...clock, ms: MAX_MS, scale: 1 }, 1, ms), { ms: MIN_MS, wrapped: true });
  const hash = buildHash("Earth", 1, ms + 26, ms, { paused: true });
  assert.equal(parseHash(hash, () => true).ms, ms + 26);
});

test("high-only lights, cloud and bump textures attach and release together", () => {
  const mat = new THREE.MeshStandardMaterial();
  const body = { data: { id: "Earth" }, mesh: { material: mat }, tilt: new THREE.Group() };
  const patched = new Set();
  const low = { map: new THREE.Texture() };
  const high = { ...low, bump: new THREE.Texture(), lights: new THREE.Texture(), cloudMask: new THREE.Texture() };
  const disposed = [];
  for (const [slot, map] of Object.entries(high)) map.addEventListener("dispose", () => disposed.push(slot));
  const apply = (maps) => bindSurface(body, maps, 1, null, patched);
  apply(low);
  apply(high);
  assert.ok(body.night);
  assert.equal(body.clouds.material.alphaMap, high.cloudMask);
  assert.equal(mat.bumpMap, high.bump);
  apply(low);
  assert.equal(body.night, null);
  assert.equal(mat.emissiveMap, null);
  assert.equal(mat.bumpMap, null);
  assert.equal(body.tilt.children.length, 0);
  assert.equal(patched.size, 0);
  assert.deepEqual(disposed.sort(), ["bump", "cloudMask", "lights"]);
});
