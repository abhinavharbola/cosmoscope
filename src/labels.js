const obstacles = "#left, #almanac, #plate, #dock, #tour, #dispatch, #dispatch-toggle, #hint, .pop";

function overlaps(a, b) {
  return a.left < b.right + 5 && a.right + 5 > b.left && a.top < b.bottom + 4 && a.bottom + 4 > b.top;
}

export function placeLabels(bodies, craft, state) {
  const items = [...Object.values(bodies), ...Object.values(craft)];
  const occupied = Array.from(document.querySelectorAll(obstacles))
    .filter((el) => !el.hidden).map((el) => el.getBoundingClientRect());
  const priority = (b) => b.data.id === state.focus ? 0 : b.data.id === state.hoverId ? 1
    : b.data.id === "Sun" ? 2 : b.parent || b.track ? 4 : 3;
  items.sort((a, b) => priority(a) - priority(b));
  for (const b of items) {
    const el = b.label;
    const focused = state.focus === b.data.id;
    const width = Math.max(28, b.data.name.length * 8.6 + 6);
    const top = Math.round(b.sy - Math.min(14 + (b.sr || 0) / 2, 80) - 16);
    const box = { left: b.sx - width / 2, right: b.sx + width / 2, top, bottom: top + 16 };
    const parent = bodies[b.parent];
    const close = parent && Math.hypot(b.sx - parent.sx, b.sy - parent.sy) < 44;
    b.shown = state.showLabels && b.onScreen && !(focused && b.sr > 70)
      && (!close || priority(b) < 2) && box.left >= 4 && box.right <= window.innerWidth - 4
      && top > 3 && box.bottom < window.innerHeight && !occupied.some((r) => overlaps(r, box));
    el.style.display = b.shown ? "block" : "none";
    if (!b.shown) continue;
    occupied.push(box);
    el.style.transform = "translate(" + b.sx.toFixed(1) + "px," + top + "px) translateX(-50%)";
    el.classList.toggle("active", focused);
    el.classList.toggle("hover", state.hoverId === b.data.id);
  }
}

export function pickBody(bodies, craft, x, y) {
  let front = null;
  let frontDistance = Infinity;
  let near = null;
  let gap = Infinity;
  for (const item of [...Object.values(bodies), ...Object.values(craft)]) {
    if (!item.onScreen) continue;
    const d = Math.hypot(item.sx - x, item.sy - y);
    if (item.sr > 4 && d < item.sr && item.cd < frontDistance) {
      front = item.data.id;
      frontDistance = item.cd;
    }
    if (d < Math.max(16, item.sr || 0) && d < gap) {
      near = item.data.id;
      gap = d;
    }
  }
  return front || near;
}
