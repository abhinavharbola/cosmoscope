import { readFile } from "node:fs/promises";
import { validateSite } from "./site.mjs";

const flags = new Set(process.argv.slice(2));
for (const flag of flags) {
  if (!["--starter", "--site"].includes(flag)) throw new Error("Unknown option " + flag);
}
const root = new URL(flags.has("--site") ? "../_site/" : "../", import.meta.url);
const starter = flags.has("--starter");
const required = {
  Earth: ["map", "lights", "cloudMask"],
  Moon: ["map", "bump"],
  Mars: ["map", "bump"],
  Mercury: ["map"],
  Venus: ["map"],
  Pluto: ["map"],
};
const maps = starter ? ["Earth", "Moon"] : Object.keys(required);
const data = JSON.parse(await readFile(new URL("textures/manifest.json", root), "utf8"));
const missing = [];
for (const id of maps) {
  const base = data.bodies?.[id]?.tiers?.["2k"];
  for (const slot of required[id]) if (!base?.[slot]) missing.push(id + "/" + slot);
}
if (missing.length) throw new Error("Missing 2k layers: " + missing.join(", "));
const checked = await validateSite(root, { maps, missions: starter ? [] : "all" });
const count = maps.reduce((n, id) => n + required[id].length, 0);
console.log("Validated", count, "base layers for", maps.join(", "));
console.log("Valid catalog entries:", checked.missions.length, checked.missions.join(", "));
