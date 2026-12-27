import { SCALE_DEFAULT } from "./hash.js";
import { sim, setScale, jumpNow } from "./sim.js";
import { VIEWS } from "./views.js";
import { has } from "./dom.js";

export function createNavigation({ world, viewCtl, pulseCtl, cancelPending, stopTour, present }) {
  return function navigate(step, origin = "manual") {
    const id = step.focus;
    if (id && !has(VIEWS, id) && !has(world.bodies, id) && !has(world.craft, id)) return;
    cancelPending();
    if (origin !== "tour") stopTour();
    if (origin !== "manual" && pulseCtl.pulse.active) pulseCtl.stop();

    if (origin !== "manual") sim.live = false;
    if (origin === "url") {
      viewCtl.forgetRestore();
      if (world.state.trueScale !== step.trueScale) world.setTrueScale(step.trueScale);
      Object.assign(world.state, {
        showOrbits: step.orbits, showLabels: step.labels, showMissions: step.missions,
      });
      sim.ms = step.ms ?? Date.now();
      setScale(step.scale ?? SCALE_DEFAULT);
      sim.paused = step.paused;
      sim.direction = step.reverse ? -1 : 1;
      sim.live = step.ms == null && sim.scale === 1 && !step.paused && !step.reverse;
    } else {
      if (step.eclipse) viewCtl.beginEclipse();
      else viewCtl.settleScale();
      if (origin === "clock") {
        if (!id && world.state.eclipseView) world.setFocus(world.state.focus);
        if (step.ms == null) jumpNow();
        else sim.ms = step.ms;
      } else if (origin === "moment" || origin === "tour") {
        if (step.when) sim.ms = step.when === "now" ? Date.now() : Date.parse(step.when);
        if (step.scale) setScale(step.scale);
        sim.paused = origin === "moment";
        sim.direction = 1;
      }
    }

    if (id) {
      if (origin !== "url" && has(world.craft, id)) world.state.showMissions = true;
      world.setFocus(id, { eclipse: !!step.eclipse, hold: !!step.eclipse });
      if (step.view) world.setView(step.view);
    }
    present(id, step.caption || "");
  };
}
