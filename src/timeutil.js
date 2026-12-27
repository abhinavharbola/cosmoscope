export const MIN_MS = Date.UTC(1801, 0, 1);
export const MAX_MS = Date.UTC(2198, 11, 31, 23, 59, 59, 999);

export function clampMs(ms) {
  const span = MAX_MS + 1 - MIN_MS;
  if (ms < MIN_MS || ms >= MAX_MS + 1) return MIN_MS + (((ms - MIN_MS) % span) + span) % span;
  return ms;
}

export function orbitWindowStart(startMs, periodDays) {
  const span = periodDays * 86400000;
  if (span >= MAX_MS - MIN_MS) return MIN_MS;
  const ideal = startMs - span / 2;
  return Math.min(Math.max(ideal, MIN_MS), MAX_MS - span);
}

export function advanceClock(clock, elapsedMs, wallMs, live = false) {
  if (clock.paused) return { ms: clock.ms, wrapped: false };
  const next = live && clock.direction > 0 && clock.scale === 1
    ? wallMs
    : clock.ms + clock.direction * clock.scale * Math.max(0, elapsedMs);
  const ms = clampMs(next);
  return { ms, wrapped: ms !== next };
}
