import { readStore, writeStore, removeStore, storeKeys } from "./storage.js";

const BASE = "https://api.nasa.gov";
let generation = 0;
const TTL_MS = 60 * 60 * 1000;

export function getApiKey() {
  return readStore("nasa_api_key") || "DEMO_KEY";
}

export function setApiKey(key) {
  const clean = String(key || "").trim();
  return clean ? writeStore("nasa_api_key", clean) : removeStore("nasa_api_key");
}

export function clearCache() {
  generation++;
  storeKeys()
    .filter((k) => k.startsWith("nasa_cache_"))
    .forEach((k) => removeStore(k));
}

function ymd(d) {
  return d.toISOString().slice(0, 10);
}

const APOD_ZONE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });

export function apodDay(now = new Date()) {
  return APOD_ZONE.format(now);
}

function readEntry(storeKey) {
  const raw = readStore(storeKey);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.t === "number" ? parsed : null;
  } catch {
    return null;
  }
}

function prune() {
  const cutoff = Date.now() - 2 * 86400000;
  for (const k of storeKeys()) {
    if (!k.startsWith("nasa_cache_")) continue;
    const entry = readEntry(k);
    if (!entry || !(entry.t > cutoff)) removeStore(k);
  }
}

prune();

async function cached(name, day, loader) {
  const id = generation;
  const storeKey = `nasa_cache_${name}`;
  const fresh = readEntry(storeKey);
  if (fresh && fresh.day === day && Date.now() - fresh.t < TTL_MS) return { data: fresh.d, day, stale: false };
  try {
    const data = await loader();
    if (generation === id) writeStore(storeKey, JSON.stringify({ t: Date.now(), day, d: data }));
    return { data, day, stale: false };
  } catch (err) {
    const old = readEntry(storeKey);
    if (old && Date.now() - old.t < 2 * 86400000) return { data: old.d, day: old.day, stale: true };
    throw err;
  }
}

function proxyBase() {
  const m = document.querySelector('meta[name="nasa-proxy"]');
  const v = m && m.getAttribute("content");
  return v ? v.trim().replace(/\/+$/, "") : "";
}

export function usesProxy() {
  return proxyBase() !== "";
}

async function getJson(path) {
  const proxy = proxyBase();
  const url = proxy ? `${proxy}${path}` : `${BASE}${path}${path.includes("?") ? "&" : "?"}api_key=${encodeURIComponent(getApiKey())}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw Object.assign(new Error("Feed unavailable"), { status: res.status });
  return res.json();
}

export function loadApod() {
  return cached("apod", apodDay(), async () => {
    const j = await getJson("/planetary/apod");
    if (!j?.url || typeof j.title !== "string" || !j.media_type) throw new Error("Invalid media");
    return { title: j.title, url: j.url, hdurl: j.hdurl, mediaType: j.media_type, date: j.date, copyright: j.copyright || null };
  });
}

export function loadNeo() {
  const today = ymd(new Date());
  return cached("neo", today, async () => {
    const j = await getJson(`/neo/rest/v1/feed?start_date=${today}&end_date=${today}`);
    const groups = j?.near_earth_objects;
    if (!groups || typeof groups !== "object" || Array.isArray(groups) || !Object.values(groups).every(Array.isArray)) {
      throw new Error("Invalid encounter data");
    }
    const list = Object.values(groups).flat();
    const rows = list
      .filter((n) => n.close_approach_data && n.close_approach_data[0])
      .map((n) => {
        const ca = n.close_approach_data[0];
        return {
          name: n.name.replace(/[()]/g, "").trim(),
          hazardous: n.is_potentially_hazardous_asteroid,
          lunarDistance: parseFloat(ca.miss_distance.lunar),
          speedKmS: parseFloat(ca.relative_velocity.kilometers_per_second),
          diameterM: n.estimated_diameter.meters.estimated_diameter_max,
        };
      });
    if (rows.length !== list.length || rows.some((r) => ![r.lunarDistance, r.speedKmS, r.diameterM].every(Number.isFinite))) {
      throw new Error("Incomplete encounter data");
    }
    rows.sort((a, b) => a.lunarDistance - b.lunarDistance);
    return { count: rows.length, closest: rows[0] || null, hazardous: rows.filter((r) => r.hazardous).length };
  });
}

export function loadFlares() {
  const end = new Date();
  const start = new Date(end.getTime() - 13 * 86400000);
  return cached("flr", ymd(end), async () => {
    const j = await getJson(`/DONKI/FLR?startDate=${ymd(start)}&endDate=${ymd(end)}`);
    if (!Array.isArray(j) || j.some((f) => typeof f?.classType !== "string" || !Number.isFinite(Date.parse(f.peakTime)))) {
      throw new Error("Invalid flare data");
    }
    const rows = j.map((f) => ({
      cls: f.classType,
      peak: f.peakTime,
    }));
    rows.sort((a, b) => (a.peak < b.peak ? 1 : a.peak > b.peak ? -1 : 0));
    return { count: rows.length, latest: rows[0] || null };
  });
}
