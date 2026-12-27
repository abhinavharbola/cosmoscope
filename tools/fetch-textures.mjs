import {
  mkdir,
  readFile,
  stat,
  readdir,
  rename,
  rm
} from "node:fs/promises";

import { atomicWrite } from "./atomic-write.mjs";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { WIDTH, usableSources, unpinned, fitsTier } from "./texture-lib.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const texDir = path.join(root, "textures");
const originals = path.join(root, "out", "originals");

const downloads = path.join(root, "out", "downloads");
const MASKS = new Set(["bump", "rough", "cloudMask"]);
const EXTS = [".tif", ".tiff", ".jpg", ".jpeg", ".png"];

const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_RETRIES = 2;

const argv = process.argv.slice(2);

const flag = (name) => argv.includes(`--${name}`);

const option = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);

  return i >= 0 && argv[i + 1]
    ? argv[i + 1].split(",")
    : fallback;
};

const numberOption = (name, fallback, min, max) => {
  const i = argv.indexOf(`--${name}`);

  if (i < 0) return fallback;

  const value = Number(argv[i + 1]);

  if (!Number.isInteger(value) || value < min || value > max) {
    console.error(
      `Invalid --${name}. Use an integer from ${min} to ${max}.`
    );

    process.exit(2);
  }

  return value;
};

const tiers = option("tier", ["2k"]);
const only = option("only", null);

const manifestOnly = flag("manifest");
const force = flag("force");
const requireSha = flag("require-sha");

const timeoutMs = numberOption(
  "timeout-ms",
  DEFAULT_TIMEOUT_MS,
  1000,
  300000
);

const retries = numberOption(
  "retries",
  DEFAULT_RETRIES,
  1,
  5
);

for (const tier of tiers) {
  if (!WIDTH[tier]) {
    console.error(`Unknown tier ${tier}. Use 2k, 4k or 8k.`);
    process.exit(2);
  }
}

const sources = JSON.parse(
  await readFile(
    new URL("./texture-sources.json", import.meta.url),
    "utf8"
  )
);

if (only?.some((id) => !Object.hasOwn(sources, id))) throw new Error("Unknown texture body");
if (requireSha) {
  const missing = unpinned(sources, only);

  if (missing.length) {
    console.error(`--require-sha is set but no sha256 is pinned for: ${missing.join(", ")}`);
    process.exit(2);
  }
}

const exists = (file) =>
  stat(file).then(
    () => true,
    () => false
  );

const failures = [];
const staged = [];

async function findOriginal(base) {
  const names = await readdir(originals).catch(() => []);

  const hit = names.find((name) =>
    EXTS.some(
      (ext) => name.toLowerCase() === `${base}${ext}`.toLowerCase()
    )
  );

  return hit ? path.join(originals, hit) : null;
}

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function verify(file, source, spec) {
  if (!source.sha256) {
    console.warn(`  warning: no sha256 pinned for ${spec.product}`);
    return;
  }

  const got = await sha256(file);

  if (got !== source.sha256) {
    throw new Error(
      `sha256 mismatch for ${spec.product}: expected ${source.sha256}, got ${got}`
    );
  }
}

async function download(source, base, spec) {
  const { url } = source;
  const ext = path.extname(new URL(url).pathname).toLowerCase();

  const target = path.join(
    downloads,
    `${base}${EXTS.includes(ext) ? ext : ".jpg"}`
  );

  const part = `${target}.${process.pid}.part`;

  await rm(part, { force: true });

  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "user-agent": "Cosmoscope texture fetcher/1.0"
      }
    });

    if (!res.ok || !res.body) {
      await res.body?.cancel();

      throw new Error(
        `HTTP ${res.status} ${res.statusText} for ${url}`
      );
    }

    await pipeline(
      Readable.fromWeb(res.body),
      createWriteStream(part)
    );

    await verify(part, source, spec);
    await rename(part, target);

    return target;
  } catch (error) {
    await rm(part, { force: true });
    throw error;
  }
}

async function acquire(id, slot, spec) {
  const base = `${id}_${slot}`;
  const candidates = usableSources(spec, requireSha);

  const original = await findOriginal(base);
  const pins = new Set(candidates.map((c) => c.sha256).filter(Boolean));
  if (original && (!force || !candidates.length)) {
    if (!candidates.length && requireSha) {
      throw new Error("Manual input has no pinned download. Original preserved.");
    }
    if (!pins.size || pins.has(await sha256(original))) return original;
    throw new Error("Original does not match pinned sources. Original preserved.");
  }

  if (!force) {
    for (const ext of EXTS) {
      const file = path.join(downloads, base + ext);
      if (await exists(file) && (!pins.size || pins.has(await sha256(file)))) return file;
    }
  }

  if (!candidates.length) {
    throw new Error(
      `No download URL. Get "${spec.product}" and save it as out/originals/${base}.tif, .jpg or .png`
    );
  }

  const errors = [];

  for (const source of candidates) {
    for (let attempt = 1; attempt <= retries; attempt++) {
      console.log(`  downloading ${source.url}${attempt > 1 ? ` (attempt ${attempt}/${retries})` : ""}`);

      try {
        return await download(source, base, spec);
      } catch (error) {
        const message =
          error.name === "TimeoutError" || error.name === "AbortError"
            ? `timed out after ${timeoutMs} ms`
            : error.message;

        errors.push(`${source.url}: ${message}`);
        console.warn(`  source failed: ${message}`);

        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, 750 * 2 ** (attempt - 1)));
        }
      }
    }
  }

  throw new Error(`all ${candidates.length} source(s) failed after ${retries} attempt(s): ${errors.join(" | ")}`);
}

async function convert(sharp, file, id, slot, wanted) {
  const meta = await sharp(file, {
    limitInputPixels: false
  }).metadata();

  const ratio = meta.width / meta.height;

  if (Math.abs(ratio - 2) > 0.04) {
    throw new Error(
      `${path.basename(file)} is ${meta.width} x ${meta.height}, not 2:1 equirectangular`
    );
  }

  let made = 0;

  for (const tier of wanted) {
    const w = WIDTH[tier];

    if (!fitsTier(meta.width, tier)) {
      console.log(
        `  ${id} ${slot} ${tier}: skipped, source is only ${meta.width} px wide`
      );

      continue;
    }

    const out = path.join(
      texDir,
      id,
      tier,
      `${slot}.jpg`
    );

    await mkdir(path.dirname(out), {
      recursive: true
    });

    let pipe = sharp(file, {
      limitInputPixels: false,
      sequentialRead: true
    }).resize(w, w / 2, {
      fit: "fill",
      kernel: "lanczos3"
    });

    pipe = MASKS.has(slot)
      ? pipe.greyscale().normalise()
      : pipe.removeAlpha().toColourspace("srgb");

    const temp = out + "." + process.pid + ".part";
    staged.push({ temp, out });
    await pipe.jpeg({ quality: 86, mozjpeg: true }).toFile(temp);

    const size = (await stat(temp)).size;

    console.log(
      `  ${id} ${slot} ${tier}: ${(size / 1048576).toFixed(2)} MB`
    );

    made += 1;
  }

  return made;
}

async function buildManifest() {
  const bodies = {};

  for (const [id, src] of Object.entries(sources)) {
    const found = {};

    for (const tier of Object.keys(WIDTH)) {
      const files = {};

      for (const slot of Object.keys(src.slots)) {
        const rel = `${id}/${tier}/${slot}.jpg`;

        if (await exists(path.join(texDir, rel))) {
          files[slot] = rel;
        }
      }

      if (Object.keys(files).length) {
        found[tier] = files;
      }
    }

    if (!Object.values(found).some((files) => files.map)) {
      continue;
    }

    const entry = {
      credit: src.credit,
      license: src.license,
      url: src.url,
      centerLon: src.centerLon
    };

    if (src.note) {
      entry.note = src.note;
    }

    if (src.bumpScale != null) {
      entry.bumpScale = src.bumpScale;
    }

    entry.tiers = found;

    bodies[id] = entry;
  }

  await mkdir(texDir, { recursive: true });
  await atomicWrite(path.join(texDir, "manifest.json"),
    `${JSON.stringify({
      version: 2,
      bodies
    }, null, 2)}\n`
  );

  const listed = Object.keys(bodies);

  console.log(
    listed.length
      ? `manifest: ${listed.join(", ")}`
      : "manifest: no textures on disk, app stays procedural"
  );
}

if (!manifestOnly) {
  let sharp;

  try {
    sharp = (await import("sharp")).default;
  } catch {
    console.error(
      "This tool needs sharp. Run npm ci"
    );

    process.exit(2);
  }

  await mkdir(downloads, { recursive: true });
  await mkdir(originals, {
    recursive: true
  });

  for (const [id, src] of Object.entries(sources)) {
    if (only && !only.includes(id)) {
      continue;
    }

    console.log(id);

    for (const [slot, spec] of Object.entries(src.slots)) {
      try {
        const file = await acquire(id, slot, spec);

        await convert(sharp, file, id, slot, tiers);
      } catch (err) {
        failures.push(`${id} ${slot}: ${err.message}`);

        console.log(
          `  ${id} ${slot}: FAILED, ${err.message}`
        );
      }
    }
  }
}

try {
  if (!failures.length) {
    for (const { temp, out } of staged) await rename(temp, out);
    await buildManifest();
  }
} finally {
  await Promise.all(staged.map(({ temp }) => rm(temp, { force: true })));
}

if (failures.length) {
  console.log(`\n${failures.length} item(s) failed:`);

  for (const failure of failures) {
    console.log(`  ${failure}`);
  }

  process.exitCode = 1;
}
