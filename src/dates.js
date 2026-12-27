import { MIN_MS, MAX_MS } from "./timeutil.js";

const pad = (n) => String(n).padStart(2, "0");

const FIRST_DAY = "1801-01-01";
const LAST_DAY = "2198-12-31";

export function inputDate(ms, tz) {
  const d = new Date(ms);
  const iso =
    tz === "utc"
      ? `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
      : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  if (iso < FIRST_DAY) return FIRST_DAY;
  if (iso > LAST_DAY) return LAST_DAY;
  return iso;
}

export function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function parseInputDate(v, tz) {
  const [y, m, d] = String(v).split("-").map(Number);
  if (!validDay(v)) return NaN;
  if (y < 1801) return MIN_MS;
  if (y > 2198) return MAX_MS;
  const ms = tz === "utc" ? Date.UTC(y, m - 1, d, 12) : new Date(y, m - 1, d, 12).getTime();
  if (!Number.isFinite(ms)) return NaN;
  return Math.min(MAX_MS, Math.max(MIN_MS, ms));
}
