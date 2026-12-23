import * as Astronomy from "astronomy-engine";
import { toThree, poleVector } from "./frame.js";
import { MIN_MS, MAX_MS, clampMs } from "./timeutil.js";
import { MOONS, POLES } from "./data.js";

export { MIN_MS, MAX_MS, clampMs, poleVector };

const MOON_BY_ID = Object.fromEntries(MOONS.map((m) => [m.id, m]));
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const D = Math.PI / 180;

const FALLBACK_PERIOD = {
  Mercury: 87.969,
  Venus: 224.701,
  Earth: 365.256,
  Mars: 686.98,
  Jupiter: 4332.589,
  Saturn: 10759.22,
  Uranus: 30685.4,
  Neptune: 60189,
  Pluto: 90560,
};

export function helioPosition(bodyId, ms) {
  if (bodyId === "Sun") return [0, 0, 0];
  return toThree(Astronomy.HelioVector(Astronomy.Body[bodyId], new Date(ms)));
}

const JUPITER_CACHE_SIZE = 8;
const jupiterCache = new Map();
function jupiterMoonsInfo(ms) {
  let info = jupiterCache.get(ms);
  if (!info) {
    info = Astronomy.JupiterMoons(new Date(ms));
    if (jupiterCache.size >= JUPITER_CACHE_SIZE) jupiterCache.delete(jupiterCache.keys().next().value);
    jupiterCache.set(ms, info);
  }
  return info;
}

function keplerianOffset(moon, ms) {
  const pole = poleVector(...POLES[moon.parent]);
  let rx = -pole[2];
  let ry = 0;
  let rz = pole[0];
  const rlen = Math.hypot(rx, ry, rz);
  if (rlen < 0.01) {
    rx = 1;
    ry = 0;
    rz = 0;
  } else {
    rx /= rlen;
    ry /= rlen;
    rz /= rlen;
  }
  const yx = pole[1] * rz - pole[2] * ry;
  const yy = pole[2] * rx - pole[0] * rz;
  const yz = pole[0] * ry - pole[1] * rx;

  const days = (ms - J2000_MS) / 86400000;
  const a = moon.semiMajorAU;
  const M = moon.phaseDeg * D + (2 * Math.PI * days) / moon.periodDays;
  const c = Math.cos(M);
  const s = Math.sin(M);
  return [a * (c * rx + s * yx), a * (c * ry + s * yy), a * (c * rz + s * yz)];
}
const OFFSET_CACHE_SIZE = 48;
const offsetCache = new Map();

function computeOffset(moon, ms) {
  if (moon.source === "ephemeris") return toThree(Astronomy.GeoMoon(new Date(ms)));
  if (moon.source === "jupiter-moons") return toThree(jupiterMoonsInfo(ms)[moon.jupiterKey]);
  return keplerianOffset(moon, ms);
}

export function moonOffset(id, ms) {
  const moon = MOON_BY_ID[id];
  if (!moon) return [0, 0, 0];
  const key = `${id}|${ms}`;
  let hit = offsetCache.get(key);
  if (!hit) {
    hit = computeOffset(moon, ms);
    if (offsetCache.size >= OFFSET_CACHE_SIZE) offsetCache.delete(offsetCache.keys().next().value);
    offsetCache.set(key, hit);
  }
  return hit;
}

export function earthAxis(ms) {
  const time = Astronomy.MakeTime(new Date(ms));
  const theta = (Astronomy.SiderealTime(time) * 15 * Math.PI) / 180;
  const toJ2000 = Astronomy.Rotation_EQD_EQJ(time);
  const pole = Astronomy.RotateVector(toJ2000, new Astronomy.Vector(0, 0, 1, time));
  const greenwich = Astronomy.RotateVector(toJ2000, new Astronomy.Vector(Math.cos(theta), Math.sin(theta), 0, time));
  return { pole: toThree(pole), greenwich: toThree(greenwich) };
}

export function orbitalPeriodDays(bodyId) {
  try {
    const p = Astronomy.PlanetOrbitalPeriod(Astronomy.Body[bodyId]);
    if (Number.isFinite(p) && p > 0) return p;
  } catch {
    return FALLBACK_PERIOD[bodyId];
  }
  return FALLBACK_PERIOD[bodyId];
}

export function orbitSamples(bodyId, startMs, periodDays, count = 360) {
  const pts = new Float32Array(count * 3);
  const stepMs = (periodDays * 86400000) / count;
  for (let i = 0; i < count; i++) {
    const p = helioPosition(bodyId, Math.min(MAX_MS, Math.max(MIN_MS, startMs + i * stepMs)));
    pts[i * 3] = p[0];
    pts[i * 3 + 1] = p[1];
    pts[i * 3 + 2] = p[2];
  }
  return pts;
}

export function distanceAU(p) {
  return Math.hypot(p[0], p[1], p[2]);
}

export function separationAU(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}


