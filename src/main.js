import { PLANETS, MOMENTS, BODIES as ALL } from "./data.js";
import { advanceClock } from "./timeutil.js";
import { createNavigation } from "./navigation.js";
import { distanceAU } from "./ephemeris.js";
import { createWorld } from "./world.js";
import { VIEWS } from "./views.js";
import { readStore } from "./storage.js";
import { createRuler } from "./ruler.js";
import { createDispatch } from "./dispatch.js";
import { formatDuration } from "./format.js";
import { $, has } from "./dom.js";
import { sim, isLive } from "./sim.js";
import { createDialog } from "./dialog.js";
import { createViewControls } from "./viewctl.js";
import { createDiag } from "./diag.js";
import { createMenus } from "./menus.js";
import { createPulseControl } from "./pulsectl.js";
import { createNav } from "./nav.js";
import { createPlate } from "./plate.js";
import { createDock } from "./dock.js";
import { createTours } from "./tours.js";
import { createHint } from "./hint.js";
import { createHashSync } from "./hashsync.js";
import { installKeys } from "./keys.js";

let world;
try {
  world = createWorld($("stage"), $("labels"), {
    onSelect: (id) => focusOn(id),
    onProgress: (done, total, id) => {
      const line = $("intro-line");
      const fill = $("intro-fill");
      if (!line || !fill) return;
      line.textContent = `Painting ${id}`;
      fill.style.width = `${(done / total) * 100}%`;
    },
  });
} catch (err) {
  if (window.cosmosFatal) {
    window.cosmosFatal(
      "Cosmoscope could not start the 3D view. Try a recent Chrome, Edge, Firefox or Safari with hardware acceleration enabled.",
      err && err.message
    );
  }
  throw err;
}

const ruler = createRuler({
  root: $("ruler"),
  track: $("ruler-track"),
  fill: $("ruler-fill"),
  time: $("ruler-time"),
  scale: $("ruler-scale"),
  last: $("ruler-last"),
});

createDispatch({
  body: $("dispatch-body"),
  badge: $("dispatch-badge"),
  key: $("api-key"),
  save: $("api-save"),
  toggle: $("dispatch-toggle"),
  panel: $("dispatch"),
});

const savedTex = readStore("cosmos_tex");
if (savedTex) world.setTextureQuality(savedTex);

const viewCtl = createViewControls(world);
const diag = createDiag(world);
const menus = createMenus();
const nav = createNav(world, focusOn);
const plate = createPlate(world);
const dock = createDock({ world, focusOn, viewCtl, onTimeJump });
const pulseCtl = createPulseControl(world, ruler);
const help = createDialog($("help"), $("help-card"), $("help-close"), $("btn-view"));
const about = createDialog($("about"), $("about-card"), $("about-close"), $("btn-view"));
const hint = createHint();
const navigate = createNavigation({
  world, viewCtl, pulseCtl, present,
  stopTour: () => tours.stop(),
  cancelPending: () => sync.cancel(),
});
const sync = createHashSync({ world, navigate });
const tours = createTours({ goTo: navigate, closeMenus: menus.close });
function focusOn(focus) {
  navigate({ focus });
}
function onTimeJump(ms) {
  navigate({ ms }, "clock");
}

const momentButtons = [];
MOMENTS.forEach((m) => {
  const b = document.createElement("button");
  if (m.needs) {
    b.hidden = true;
    momentButtons.push([m.needs, b]);
  }
  b.innerHTML = `${m.label}<small>${m.iso.slice(0, 10)}</small>`;
  b.addEventListener("click", () => {
    navigate({ ...m, when: m.iso, caption: m.caption || m.label }, "moment");
    menus.close();
  });
  $("moments").appendChild(b);
});

$("btn-help").addEventListener("click", () => {
  menus.close();
  help.toggle(true);
});

$("btn-about").addEventListener("click", () => {
  menus.close();
  about.toggle(true);
});

$("btn-pulse").addEventListener("click", pulseCtl.toggle);
$("ruler-close").addEventListener("click", pulseCtl.stop);

installKeys({ focusOn, menus, help, about, tours, pulseCtl, viewCtl, diag, onTimeJump });

$("track-jump").addEventListener("click", () => {
  const craft = world.craft[world.state.focus];
  if (!craft) return;
  navigate({ focus: world.state.focus, ms: craft.track.startMs }, "clock");
  sim.paused = true;
});

$("copy-link").addEventListener("click", async () => {
  const url = sync.write();
  if (!url) return;
  const status = $("share-status");
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = "Link copied";
  } catch {
    status.textContent = "Copy the address bar link";
  }
  setTimeout(() => { status.textContent = ""; }, 3000);
});

function present(id, caption) {
  $("event-caption").textContent = caption;
  $("event-caption").hidden = !caption;
  dock.renderDock();
  dock.renderClock();
  if (!id) return;
  nav.setActive(id);
  plate.renderPlate(id);
  document.title = has(VIEWS, id) ? "Cosmoscope" : `${has(world.craft, id) ? world.craft[id].data.name : id} | Cosmoscope`;
  syncFlight();
}

let flightFlag = "";
function syncFlight() {
  $("copy-link").disabled = sync.waiting() || !!world.state.trans;
  const v = world.state.trans ? "1" : "0";
  if (v === flightFlag) return;
  flightFlag = v;
  document.body.setAttribute("data-flying", v);
}

nav.setActive("Overview");
sync.read(true);

function hideIntro() {
  const intro = $("intro");
  if (!intro || intro.classList.contains("gone")) return;
  intro.classList.add("gone");
  setTimeout(() => intro.remove(), 400);
  hint.show();
}

world
  .loadMissions()
  .then((list) => {
    nav.buildMissionIndex(list);
    for (const [needed, button] of momentButtons) button.hidden = !has(world.craft, needed);
  })
  .catch((err) => console.warn("Missions index failed", err))
  .finally(() => {
    sync.ready();
  });

world
  .loadTextures()
  .catch((err) => console.warn("Texture loading failed", err))
  .finally(() => {
    hideIntro();
    const id = world.state.focus;
    if (has(ALL, id)) plate.renderSource(id);
  });

let last = performance.now();
let slowTick = 0;
let hashTick = 0;
let clockTick = 0;
let fpsAvg = 60;

let background = false;
document.addEventListener("visibilitychange", () => {
  background = document.hidden;
  last = performance.now();
});

function step(now) {
  const elapsed = Math.max(0, now - last);
  last = now;
  if (elapsed > 0) fpsAvg += (1000 / elapsed - fpsAvg) * 0.05;
  diag.setFps(fpsAvg);

  if (!background && !world.state.trans?.hold && !sync.waiting()) {
    const next = advanceClock(sim, elapsed, Date.now(), isLive());
    if (next.wrapped && pulseCtl.pulse.active) {
      world.stopPulse();
      pulseCtl.pulse.active = false;
      ruler.log("Pulse stopped because the clock wrapped");
    }
    sim.ms = next.ms;
  }

  const out = world.update(sim.ms, sim.paused ? 0 : sim.scale * sim.direction, now);
  out.arrivals.forEach((a) => {
    ruler.log(`<b>${a.name}</b> reached after ${formatDuration(a.seconds)}`);
  });

  if (pulseCtl.pulse.active) {
    if (out.pulseRadius === null) {
      pulseCtl.pulse.active = false;
      ruler.log(out.pulseEnd === "reversed" ? "Pulse stopped because time ran backwards" : "Pulse has left the mapped region");
    } else {
      const distances = {};
      for (const p of PLANETS) distances[p.id] = distanceAU(world.bodies[p.id].pos);
      ruler.update(out.pulseRadius, (sim.ms - pulseCtl.pulse.startMs) / 1000, distances);
    }
  }

  if (now - clockTick > 80) {
    clockTick = now;
    dock.renderClock();
  }
  dock.renderDock();

  if (now - slowTick > 400) {
    slowTick = now;
    dock.renderAlmanac();
    nav.renderIndex();
    plate.updateLive();
    if (has(ALL, world.state.focus)) plate.renderSource(world.state.focus);
    else if (has(world.craft, world.state.focus)) plate.renderCraftSource(world.state.focus);
    if (diag.isOn()) diag.render();
  }
  if (now - hashTick > 1000) {
    hashTick = now;
    sync.write();
  }

  syncFlight();
  world.render();
}

let frameErrors = 0;

function frame(now) {
  try {
    step(now);
    frameErrors = 0;
    if (!window.cosmosReady) hideIntro();
    window.cosmosReady = true;
  } catch (err) {
    frameErrors += 1;
    console.error(err);
    if (frameErrors >= 30) {
      if (window.cosmosFatal) window.cosmosFatal("Cosmoscope stopped because of a repeated error.", err && err.message);
      return;
    }
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
