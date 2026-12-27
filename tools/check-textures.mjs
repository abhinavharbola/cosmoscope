import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { parseManifest } from "../src/texmanifest.js";
import { BODIES } from "../src/data.js";
import { WIDTH } from "./texture-lib.mjs";

export async function checkTextures(root, required = []) {
  const dir = new URL("textures/", root);
  const raw = JSON.parse(await readFile(new URL("manifest.json", dir), "utf8"));
  const entries = parseManifest(raw);
  if (raw.version !== 2 || !raw.bodies || Array.isArray(raw.bodies) || typeof raw.bodies !== "object") {
    throw new Error("Expected a version 2 texture manifest");
  }
  for (const id of required) {
    if (!entries[id]?.tiers["2k"]?.map) throw new Error("Missing required 2k map for " + id);
  }
  for (const id of Object.keys(raw.bodies)) {
    const entry = entries[id];
    if (!Object.hasOwn(BODIES, id) || !entry?.tiers["2k"]?.map) throw new Error("Invalid body or missing base map: " + id);
    for (const [tier, slots] of Object.entries(raw.bodies[id].tiers)) {
      if (!entry.tiers[tier]) throw new Error("Unknown or empty tier: " + tier);
      for (const [slot, file] of Object.entries(slots)) {
        if (entry.tiers[tier][slot] !== file) throw new Error("Invalid texture slot or file: " + slot);
        const bytes = await readFile(new URL(file, dir));
        const image = sharp(bytes, { failOn: "warning" });
        const { width, height } = await image.metadata();
        if (width !== WIDTH[tier] || height !== width / 2) throw new Error("Wrong dimensions: " + file);
        await image.resize(16).raw().toBuffer();
      }
    }
  }
  return Object.keys(entries);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const expected = process.argv.slice(2).flatMap((a) => a.split(",")).filter(Boolean);
  const ids = await checkTextures(new URL("../", import.meta.url), expected);
  console.log(ids.length ? "Validated maps: " + ids.join(", ") : "Procedural surfaces only");
}
