import { PLANETS, MOONS } from "./data.js";
import { helioPosition, moonOffset } from "./ephemeris.js";
import { moonDisplayDistance } from "./moonlayout.js";

export function updatePositions(bodies, craft, ms, trueScale) {
  bodies.Sun.physical = bodies.Sun.pos = [0, 0, 0];
  for (const { id } of PLANETS) {
    const body = bodies[id];
    body.physical = body.pos = helioPosition(id, ms);
  }
  for (const moon of MOONS) {
    const body = bodies[moon.id];
    const parent = bodies[moon.parent];
    const offset = moonOffset(moon.id, ms);
    const len = Math.hypot(...offset);
    const factor = len ? moonDisplayDistance(moon, parent, len, trueScale) / len : 0;
    body._trueOffset = offset;
    body.physical = offset.map((v, i) => parent.physical[i] + v);
    body.pos = trueScale ? body.physical : offset.map((v, i) => parent.pos[i] + v * factor);
  }
  for (const entry of Object.values(craft)) {
    entry.simMs = ms;
    entry.active = entry.track.inRange(ms);
    entry.pos = entry.track.positionAt(ms);
  }
}
