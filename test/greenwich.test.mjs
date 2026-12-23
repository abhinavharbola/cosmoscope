import test from "node:test";
import assert from "node:assert/strict";

let A = null;
try {
  A = await import("astronomy-engine");
} catch {
  A = null;
}
const skip = A ? false : "astronomy-engine not installed";

const deg = (rad) => (rad * 180) / Math.PI;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => deg(Math.acos(Math.min(1, Math.max(-1, dot(a, b)))));

test("the Greenwich meridian sits at sidereal time from the equinox at the J2000 epoch", { skip }, async () => {
  const { earthAxis } = await import("../src/ephemeris.js");
  const { poleVector } = await import("../src/frame.js");
  const ms = Date.UTC(2000, 0, 1, 12);
  const expected = poleVector(A.SiderealTime(new Date(ms)) * 15, 0);
  assert.ok(angle(earthAxis(ms).greenwich, expected) < 0.01);
});

test("the Greenwich vector is a unit vector on the equator of the returned pole", { skip }, async () => {
  const { earthAxis } = await import("../src/ephemeris.js");
  for (const ms of [Date.UTC(1801, 5, 1), Date.UTC(2026, 10, 7), Date.UTC(2198, 5, 1)]) {
    const { pole, greenwich } = earthAxis(ms);
    assert.ok(Math.abs(Math.hypot(...pole) - 1) < 1e-9);
    assert.ok(Math.abs(Math.hypot(...greenwich) - 1) < 1e-9);
    assert.ok(Math.abs(dot(pole, greenwich)) < 1e-9);
  }
});

test("the pole precesses away from the J2000 pole by about 1.1 degrees at the range ends", { skip }, async () => {
  const { earthAxis } = await import("../src/ephemeris.js");
  const { poleVector } = await import("../src/frame.js");
  const j2000 = poleVector(0, 90);
  const drift = (ms) => angle(earthAxis(ms).pole, j2000);
  assert.ok(drift(Date.UTC(2000, 0, 1, 12)) < 0.01);
  assert.ok(drift(Date.UTC(2026, 10, 7)) > 0.1 && drift(Date.UTC(2026, 10, 7)) < 0.2);
  for (const ms of [Date.UTC(1801, 5, 1), Date.UTC(2198, 5, 1)]) {
    assert.ok(drift(ms) > 1.0 && drift(ms) < 1.25, String(drift(ms)));
  }
});
