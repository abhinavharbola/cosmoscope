import { VIEWS } from "./views.js";
import { parseHash, buildHash } from "./hash.js";
import { has } from "./dom.js";
import { sim, isLive } from "./sim.js";

export function createHashSync({ world, navigate }) {
  let pending = null;
  let loading = true;
  const known = (id) => has(VIEWS, id) || has(world.bodies, id) || has(world.craft, id);

  function read(initial = false) {
    const snapshot = parseHash(location.hash, (id) => known(id) || /^[A-Za-z][A-Za-z0-9]{0,31}$/.test(id));
    pending = null;
    if (snapshot.focus && !known(snapshot.focus) && loading) {
      pending = snapshot;
      return;
    }
    if (!known(snapshot.focus)) snapshot.focus = "Overview";
    if (initial && snapshot.focus === "Overview" && !snapshot.view) snapshot.focus = null;
    navigate(snapshot, "url");
  }

  function ready() {
    loading = false;
    if (!pending) return;
    const snapshot = pending;
    pending = null;
    if (!known(snapshot.focus)) snapshot.focus = "Overview";
    navigate(snapshot, "url");
  }

  function write() {
    if (pending || world.state.trans) return null;
    const s = world.state;
    const hash = buildHash(s.focus, sim.scale, sim.ms, Date.now(), {
      paused: sim.paused, reverse: sim.direction < 0, live: isLive(),
      trueScale: s.trueScale, orbits: s.showOrbits, labels: s.showLabels,
      missions: s.showMissions, view: world.getView(),
    });
    const url = new URL(location.href);
    url.hash = hash;
    if (url.href !== location.href) {
      try {
        history.replaceState(null, "", url.href);
      } catch {
        return url.href;
      }
    }
    return url.href;
  }

  window.addEventListener("hashchange", () => read());
  return { read, write, ready, cancel: () => { pending = null; }, waiting: () => !!pending };
}
