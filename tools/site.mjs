import { cp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { injectProxy } from "./inject-proxy.mjs";
import { checkTextures } from "./check-textures.mjs";
import { parseCatalog, MAX_CATALOG_KB, CATALOG_VERSION } from "../src/missions.js";
import { MOMENTS } from "../src/data.js";

export async function validateSite(root, options = {}) {
  const maps = await checkTextures(root, options.maps);
  const bytes = await readFile(new URL("data/missions.json", root));
  if (bytes.length > MAX_CATALOG_KB * 1024) throw new Error("Mission catalog too large");
  const raw = JSON.parse(bytes);
  const catalog = parseCatalog(raw);
  if (raw.version !== CATALOG_VERSION || !raw.objects || Array.isArray(raw.objects) || typeof raw.objects !== "object") {
    throw new Error("Invalid mission catalog");
  }
  const config = JSON.parse(await readFile(new URL("missions-sources.json", import.meta.url)));
  const ids = config.objects.map((o) => o.id);
  const required = options.missions === "all" ? ids : options.missions || [];
  for (const id of new Set([...Object.keys(raw.objects), ...required])) {
    const obj = catalog.objects[id];
    if (!ids.includes(id) || !obj) throw new Error("Missing or invalid mission: " + id);
    const end = obj.epochMs + obj.t.at(-1) * 1000;
    for (const event of MOMENTS.filter((m) => m.needs === id)) {
      const time = Date.parse(event.iso);
      if (time < obj.epochMs || time > end) throw new Error("Missing event coverage: " + id);
    }
  }
  return { maps, missions: Object.keys(catalog.objects) };
}

export async function assemble(root, output, proxy = "", requirements = {}) {
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const name of ["src", "vendor", "textures", "data", "LICENSE"]) {
    await cp(new URL(name, root), new URL(name, output), { recursive: true });
  }
  const html = await readFile(new URL("index.html", root), "utf8");
  await writeFile(new URL("index.html", output), proxy ? injectProxy(html, proxy) : html);
  return validateSite(output, requirements);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = new URL("../", import.meta.url);
  const { NASA_PROXY_URL, FETCH_TEXTURES, BAKE_MISSIONS, REQUIRED_MAPS, REQUIRED_MISSIONS } = process.env;
  const list = (s = "") => s.split(",").map((id) => id.trim()).filter(Boolean);
  const maps = list(REQUIRED_MAPS);
  if (FETCH_TEXTURES === "true") maps.push("Earth", "Moon");
  const missions = BAKE_MISSIONS === "true" ? "all" : list(REQUIRED_MISSIONS);
  const result = await assemble(root, new URL("_site/", root), NASA_PROXY_URL, { maps, missions });
  console.log("Release assets", result);
}
