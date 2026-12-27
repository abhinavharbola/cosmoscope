import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SUN, PLANETS, MOONS, AU_KM, C_AU_S, POLES } from "./data.js";
import { bindSurface } from "./surfaces.js";
import { createCameraRig, eclipseDirection } from "./camera.js";
import { updatePositions } from "./positions.js";
import { placeLabels, pickBody } from "./labels.js";
import { moonOffset, orbitSamples, orbitalPeriodDays, earthAxis, poleVector, distanceAU } from "./ephemeris.js";
import { orbitWindowStart } from "./timeutil.js";
import { moonSpinAngle, nodeOffset, primeMeridianRad, rotateByInverse } from "./frame.js";
import { buildMaps, sunMap, ringTexture, glowTexture, loadManifest, loadSurface, disposeMaps } from "./textures.js";
import { TIERS, BASE_TIER, availableTiers, surfaceKey } from "./texmanifest.js";
import { createSky } from "./sky.js";
import { circleSprite, radialRing, atmosphereMaterial, pulseMaterial } from "./materials.js";
import { createSpin, stepSpin } from "./spin.js";
import { crossingSeconds } from "./pulse.js";
import { VIEWS, OVERVIEW_DIST } from "./views.js";
import { eclipseSlot, updateEclipseUniforms } from "./shadows.js";
import { MOON_SYSTEMS } from "./moonlayout.js";
import { createTrack, pathPoints, pathHead, trailAlpha, trailSpanMs, loadCatalog } from "./missions.js";

const ART_BASE = 0.035;
const PULSE_MAX_AU = 120;
const ECLIPSE_VIEW_AU = 0.00025;
const ORBIT_REBUILD_MS = 25 * 365.25 * 86400000;
const SUN_INTENSITY = 7;
const UP = new THREE.Vector3(0, 1, 0);
const TEXTURE_FIRST = ["Earth", "Sun", "Jupiter", "Saturn", "Mars"];
const TEXTURE_ORDER = [
  ...TEXTURE_FIRST,
  ...[SUN, ...PLANETS, ...MOONS].map((b) => b.id).filter((id) => !TEXTURE_FIRST.includes(id)),
];

const isView = (id) => Object.hasOwn(VIEWS, id);

function artisticRadius(body) {
  if (body.id === "Sun") return 0.1;
  return ART_BASE * Math.pow(body.radiusKm / 6371, 0.45);
}

function trueRadius(body) {
  return body.radiusKm / AU_KM;
}

function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function createWorld(canvas, labelsEl, hooks = {}) {
  const onSelect = hooks.onSelect || (() => {});
  const onProgress = hooks.onProgress || (() => {});

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1e-8, 1e4);
  camera.position.copy(new THREE.Vector3(0.35, 0.5, 0.8).normalize().multiplyScalar(OVERVIEW_DIST));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.zoomSpeed = 1.1;
  controls.maxDistance = 400;
  controls.minDistance = 0.01;

  scene.add(new THREE.AmbientLight(0xffffff, 0.1));
  const sunLight = new THREE.PointLight(0xffffff, SUN_INTENSITY, 0, 0);
  scene.add(sunLight);

  const sky = createSky();
  scene.add(sky.object);

  const bodies = {};
  const craft = Object.create(null);
  const state = {
    trueScale: false,
    showOrbits: true,
    showLabels: true,
    showMissions: true,
    missionSource: null,
    missionGenerated: null,
    focus: "Overview",
    center: [0, 0, 0],
    trans: null,
    lastNow: null,
    lastSimMs: null,
    contextLost: false,
    hoverId: null,
    orbitBuiltMs: null,
    degraded: false,
    textured: new Set(),
    surfaces: {},
    textureQuality: BASE_TIER,
    textureMs: null,
    eclipseView: false,
  };
  const rig = createCameraRig(camera, controls, state);
  let surfaceManifest = Object.create(null);
  const surfaceTokens = {};
  const patched = new Set();

  const eclipseUniforms = { Earth: eclipseSlot(THREE), Moon: eclipseSlot(THREE) };

  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    if (state.degraded) return;
    state.degraded = true;
    console.warn("A custom shader failed to compile. Falling back to plain materials.");
    patched.forEach((m) => {
      m.customProgramCacheKey = () => "plain";
      m.onBeforeCompile = () => {};
      m.needsUpdate = true;
    });
    Object.values(bodies).forEach((b) => {
      if (b.atmos) b.atmos.visible = false;
    });
    pulse.mesh.material = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.12,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  };

  function buildBody(data, isSun = false) {
    const group = new THREE.Group();
    const tilt = new THREE.Group();
    const pole = POLES[data.id];
    if (pole) {
      const pv = poleVector(pole[0], pole[1]);
      tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(pv[0], pv[1], pv[2]).normalize());
    }
    let mesh;
    if (isSun) {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.MeshBasicMaterial({ color: 0xffb040 }));
    } else {
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(1, 128, 96),
        new THREE.MeshStandardMaterial({ color: data.palette[0], roughness: 0.95, metalness: 0 })
      );
    }
    tilt.add(mesh);
    let rings = null;
    if (data.rings) {
      rings = radialRing(data.rings.innerKm / data.radiusKm, data.rings.outerKm / data.radiusKm, ringTexture(data.rings));
      patched.add(rings.material);
      tilt.add(rings);
    }
    group.add(tilt);

    let atmos = null;
    if (data.atmosphere) {
      atmos = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), atmosphereMaterial(data.atmosphere));
      atmos.renderOrder = 5;
      group.add(atmos);
    }
    scene.add(group);

    const marker = circleSprite(isSun ? "#ffd27a" : data.palette[0]);
    marker.scale.set(0.011, 0.011, 1);
    marker.renderOrder = 10;
    scene.add(marker);

    const label = document.createElement("button");
    label.className = "label";
    label.textContent = data.name;
    label.addEventListener("click", () => onSelect(data.id));
    labelsEl.appendChild(label);

    let orbit = null;
    if (!isSun && !data.parent) {
      orbit = new THREE.LineLoop(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
      );
      orbit.frustumCulled = false;
      scene.add(orbit);
    }

    const body = {
      data,
      parent: data.parent || null,
      group,
      tilt,
      mesh,
      rings,
      atmos,
      clouds: null,
      marker,
      label,
      orbit,
      orbitN: 0,
      orbitPts: null,
      orbitCol: null,
      orbitRGB: orbit ? new THREE.Color(data.palette[0]).lerp(new THREE.Color(0xffffff), 0.3) : null,
      sunDir: new THREE.Vector3(1, 0, 0),
      spin: createSpin(),
      orbitHead: -1,
      night: null,
      ringSun: rings ? rings.userData.sun : null,
      tiltInv: tilt.quaternion.clone().invert(),
      phi: pole && data.W0 !== undefined ? nodeOffset(tilt.quaternion, pole[0]) : 0,
      onScreen: false,
      cd: 0,
      pos: [0, 0, 0],
      radius: 0,
      sx: 0,
      sy: 0,
      sr: 0,
      shown: false,
      _trueOffset: [0, 0, 0],
    };
    bodies[data.id] = body;
    return body;
  }

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
    })
  );
  scene.add(glow);

  buildBody(SUN, true);
  PLANETS.forEach((p) => buildBody(p));
  MOONS.forEach((m) => buildBody(m));

  const CRAFT_PATH_POINTS = 2400;

  function buildCraft(entry) {
    const track = createTrack(entry);
    const path = pathPoints(entry, CRAFT_PATH_POINTS);
    const line = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
    );
    line.frustumCulled = false;
    const col = new Float32Array(path.ms.length * 4);
    line.geometry.setAttribute("position", new THREE.BufferAttribute(path.pts, 3));
    line.geometry.setAttribute("color", new THREE.BufferAttribute(col, 4));
    line.geometry.computeBoundingSphere();
    scene.add(line);

    const marker = circleSprite(entry.color);
    marker.scale.set(0.009, 0.009, 1);
    marker.renderOrder = 10;
    scene.add(marker);

    const label = document.createElement("button");
    label.className = "label craft";
    label.textContent = entry.name;
    label.addEventListener("click", () => onSelect(entry.id));
    labelsEl.appendChild(label);

    craft[entry.id] = {
      data: entry,
      track,
      path,
      line,
      col,
      rgb: new THREE.Color(entry.color).lerp(new THREE.Color(0xffffff), 0.15),
      span: trailSpanMs(entry),
      head: -1,
      marker,
      label,
      pos: [0, 0, 0],
      active: false,
      onScreen: false,
      shown: false,
      sx: 0,
      sy: 0,
      cd: 0,
    };
  }

  function clearCraft() {
    for (const id of Object.keys(craft)) {
      const cr = craft[id];
      scene.remove(cr.line);
      scene.remove(cr.marker);
      cr.line.geometry.dispose();
      cr.line.material.dispose();
      cr.marker.material.map.dispose();
      cr.marker.material.dispose();
      cr.label.remove();
      delete craft[id];
    }
    if (!isView(state.focus) && !Object.hasOwn(bodies, state.focus)) state.focus = "Overview";
  }

  function setMissions(catalog) {
    clearCraft();
    state.missionSource = catalog.source;
    state.missionGenerated = catalog.generated;
    for (const entry of Object.values(catalog.objects)) {
      if (!Object.hasOwn(bodies, entry.id) && !isView(entry.id)) buildCraft(entry);
    }
    return Object.values(craft).map((c) => c.data);
  }

  async function loadMissions(url) {
    try {
      return setMissions(await loadCatalog(url));
    } catch (err) {
      console.warn("Missions unavailable", err);
      return [];
    }
  }

  function updateCraftPath(cr) {
    const ms = cr.path.ms;
    const head = pathHead(ms, cr.simMs);
    if (head === cr.head) return;
    cr.head = head;
    const at = ms[head];
    const col = cr.col;
    const c = cr.rgb;
    for (let i = 0; i < ms.length; i++) {
      col[i * 4] = c.r;
      col[i * 4 + 1] = c.g;
      col[i * 4 + 2] = c.b;
      col[i * 4 + 3] = trailAlpha(at - ms[i], cr.span);
    }
    cr.line.geometry.attributes.color.needsUpdate = true;
  }

  function craftFocusDistance(cr) {
    return Math.min(30, Math.max(0.02, 0.1 * distanceAU(cr.pos)));
  }

  function minDistanceFor(id, eclipse = false) {
    if (eclipse) return 1e-4;
    if (isView(id)) return 0.01;
    if (Object.hasOwn(craft, id)) return 1e-4;
    return displayRadius(bodies[id].data) * 1.15;
  }

  const moonRings = {};
  for (const m of MOONS) {
    const ring = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(
        Array.from({ length: 128 }, (_, i) => {
          const a = (i / 128) * Math.PI * 2;
          return new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
        })
      ),
      new THREE.LineBasicMaterial({ color: 0x9a9a9a, transparent: true, opacity: 0.4, depthWrite: false })
    );
    ring.frustumCulled = false;
    scene.add(ring);
    moonRings[m.id] = ring;
  }

  const pulse = {
    emitMs: null,
    prevElapsed: 0,
    prevDist: {},
    mesh: new THREE.Mesh(new THREE.SphereGeometry(1, 96, 48), pulseMaterial()),
    logged: new Set(),
    radius: 0,
    end: null,
  };
  pulse.mesh.visible = false;
  pulse.mesh.renderOrder = 20;
  pulse.mesh.frustumCulled = false;
  scene.add(pulse.mesh);

  let rebuildQueue = [];
  let rebuildMs = 0;

  function buildOrbit(p, startMs) {
    const b = bodies[p.id];
    const period = orbitalPeriodDays(p.id);
    const n = period > 20000 ? 720 : 360;
    const pts = orbitSamples(p.id, orbitWindowStart(startMs, period), period, n);
    b.orbitN = n;
    b.orbitHead = -1;
    b.orbitPts = pts;
    b.orbitCol = new Float32Array(n * 4);
    b.orbit.geometry.dispose();
    b.orbit.geometry.setAttribute("position", new THREE.BufferAttribute(pts, 3));
    b.orbit.geometry.setAttribute("color", new THREE.BufferAttribute(b.orbitCol, 4));
    b.orbit.geometry.computeBoundingSphere();
  }

  function rebuildOrbits(startMs, immediate) {
    state.orbitBuiltMs = startMs;
    rebuildMs = startMs;
    rebuildQueue = PLANETS.slice();
    if (immediate) while (rebuildQueue.length) buildOrbit(rebuildQueue.shift(), rebuildMs);
  }

  function updateTrail(b) {
    const n = b.orbitN;
    if (!n) return;
    const pts = b.orbitPts;
    const px = b.pos[0];
    const py = b.pos[1];
    const pz = b.pos[2];
    let head = 0;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const dx = pts[i * 3] - px;
      const dy = pts[i * 3 + 1] - py;
      const dz = pts[i * 3 + 2] - pz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) {
        best = d;
        head = i;
      }
    }
    if (head === b.orbitHead) return;
    b.orbitHead = head;
    const col = b.orbitCol;
    const c = b.orbitRGB;
    for (let i = 0; i < n; i++) {
      const behind = ((head - i + n) % n) / n;
      const a = 0.07 + 0.8 * Math.pow(1 - behind, 3.4);
      col[i * 4] = c.r;
      col[i * 4 + 1] = c.g;
      col[i * 4 + 2] = c.b;
      col[i * 4 + 3] = a;
    }
    b.orbit.geometry.attributes.color.needsUpdate = true;
  }

  async function setSurfaceTier(id, wanted) {
    const entry = surfaceManifest[id];
    const cur = state.surfaces[id];
    const b = bodies[id];
    if (!entry || !cur || !b) return;
    surfaceTokens[id] = (surfaceTokens[id] || 0) + 1;
    const token = surfaceTokens[id];
    if (cur.key === surfaceKey(entry, wanted)) return;
    const loaded = await loadSurface(entry, wanted, cur.files);
    if (!loaded) return;
    if (token !== surfaceTokens[id]) {
      disposeMaps(loaded.maps);
      return;
    }
    const maps = {};
    for (const slot of Object.keys(loaded.files)) maps[slot] = loaded.maps[slot] || b.maps[slot];
    bindSurface(b, maps, entry.bumpScale ?? 0.9, eclipseUniforms[id], patched, state.degraded);
    cur.tier = loaded.tier;
    cur.key = loaded.key;
    cur.files = loaded.files;
  }

  function syncTiers() {
    for (const id of Object.keys(state.surfaces)) {
      const wanted = id === state.focus ? state.textureQuality : BASE_TIER;
      setSurfaceTier(id, wanted).catch((err) => console.warn(`Texture detail for ${id} failed`, err));
    }
  }

  function setTextureQuality(q) {
    if (!TIERS.includes(q)) return;
    state.textureQuality = q;
    syncTiers();
  }

  function textureTiers() {
    return availableTiers(surfaceManifest);
  }

  async function loadTextures() {
    const started = performance.now();
    surfaceManifest = await loadManifest();
    if (!availableTiers(surfaceManifest).includes(state.textureQuality)) state.textureQuality = BASE_TIER;
    const total = TEXTURE_ORDER.length;
    let done = 0;
    const queue = new Set(TEXTURE_ORDER);
    while (queue.size) {
      const id = queue.has(state.focus) ? state.focus : queue.values().next().value;
      queue.delete(id);
      const b = bodies[id];
      if (!b) continue;
      try {
        let maps = null;
        let bumpScale;
        const entry = surfaceManifest[id];
        const real = entry ? await loadSurface(entry, BASE_TIER) : null;
        if (real) {
          maps = real.maps;
          bumpScale = entry.bumpScale ?? undefined;
          state.textured.add(id);
          state.surfaces[id] = {
            tier: real.tier,
            key: real.key,
            files: real.files,
            credit: entry.credit,
            license: entry.license,
            note: entry.note,
            url: entry.url,
          };
        } else if (id === "Sun") maps = { map: await sunMap() };
        else maps = await buildMaps(b.data);
        bindSurface(b, maps, bumpScale, eclipseUniforms[id], patched, state.degraded);
      } catch (err) {
        console.warn(`Texture for ${id} failed`, err);
      }
      done += 1;
      onProgress(done, total, id);
      if (id === state.focus) syncTiers();
      if (done === 1) await sky.load().catch((err) => console.warn("Texture for sky failed", err));
    }
    state.textureMs = performance.now() - started;
    syncTiers();
  }

  function displayRadius(data) {
    return state.trueScale ? trueRadius(data) : artisticRadius(data);
  }

  function desiredDistance(id) {
    if (isView(id)) return VIEWS[id].dist;
    if (state.eclipseView) return ECLIPSE_VIEW_AU;
    if (Object.hasOwn(craft, id)) return craftFocusDistance(craft[id]);
    const b = bodies[id];
    const ringFactor = b.data.rings ? 2.4 : 1;
    if (state.trueScale) {
      const sys = MOON_SYSTEMS[id];
      if (sys && Number.isFinite(sys.aMax)) {
        return Math.max(b.radius * 4 * ringFactor, sys.aMax * 1.5);
      }
      return Math.max(b.radius * 3, 1e-7);
    }
    return Math.max(b.radius * 4 * ringFactor, 1e-7);
  }

  function setFocus(id, options = {}) {
    if (!isView(id) && !Object.hasOwn(bodies, id) && !Object.hasOwn(craft, id)) return;
    state.focus = id;
    state.eclipseView = !!options.eclipse;
    syncTiers();
    rig.fly(minDistanceFor(id, !!options.eclipse), !!options.hold);
  }

  function update(simMs, timeScale, nowMs) {
    const jumped = state.lastSimMs !== null && Math.abs(simMs - state.lastSimMs) > 365.25 * 86400000;
    state.lastSimMs = simMs;
    if (state.orbitBuiltMs === null) rebuildOrbits(simMs, true);
    else if (Math.abs(simMs - state.orbitBuiltMs) > ORBIT_REBUILD_MS) rebuildOrbits(simMs, jumped);
    if (rebuildQueue.length) buildOrbit(rebuildQueue.shift(), rebuildMs);

    const frameDt = state.lastNow === null ? 0 : Math.min(0.1, Math.max(0, (nowMs - state.lastNow) / 1000));
    state.lastNow = nowMs;
    for (const body of Object.values(bodies)) body.radius = displayRadius(body.data);
    updatePositions(bodies, craft, simMs, state.trueScale);

    const focusCraft = Object.hasOwn(craft, state.focus) ? craft[state.focus] : null;
    const targetPos = isView(state.focus) ? [0, 0, 0] : focusCraft ? focusCraft.pos : bodies[state.focus].pos;

    const direction = state.trans && state.eclipseView
      ? eclipseDirection(bodies.Earth.pos, bodies.Moon._trueOffset, bodies.Earth.radius)
      : null;
    rig.update(targetPos, state.trans ? Math.max(desiredDistance(state.focus), 1e-7) : 0, direction, nowMs);

    const c = state.center;
    const halfH = window.innerHeight / 2;
    const tanHalf = Math.tan((camera.fov * Math.PI) / 360);
    const sunRel = new THREE.Vector3(-c[0], -c[1], -c[2]);
    const tmp = new THREE.Vector3();
    {
      const earthRel = [bodies.Earth.pos[0] - c[0], bodies.Earth.pos[1] - c[1], bodies.Earth.pos[2] - c[2]];
      const moonOff = bodies.Moon._trueOffset;
      const moonRel = [earthRel[0] + moonOff[0], earthRel[1] + moonOff[1], earthRel[2] + moonOff[2]];
      updateEclipseUniforms(eclipseUniforms, [sunRel.x, sunRel.y, sunRel.z], earthRel, moonRel, state.trueScale);
    }

    const earthBody = bodies.Earth;
    const axis = earthAxis(simMs);
    earthBody.tilt.quaternion.setFromUnitVectors(UP, tmp.set(axis.pole[0], axis.pole[1], axis.pole[2]));
    const gwLocal = rotateByInverse(earthBody.tilt.quaternion, axis.greenwich);
    const earthSpin = Math.atan2(-gwLocal[2], gwLocal[0]);
    const shellScale = state.trueScale ? 1.02 : 1.05;
    const camLen = camera.position.length();
    const fadeId = bodies[state.focus]?.data.parent || state.focus;

    for (const id of Object.keys(bodies)) {
      const b = bodies[id];
      const rx = b.pos[0] - c[0];
      const ry = b.pos[1] - c[1];
      const rz = b.pos[2] - c[2];
      b.group.position.set(rx, ry, rz);
      b.marker.position.set(rx, ry, rz);
      b.tilt.scale.setScalar(b.radius);

      const periodSec = Math.abs(b.data.rotationHours) * 3600;
      const spinSign = b.data.spinSign ?? 1;
      if (b.data.parent) {
        b.mesh.rotation.y = moonSpinAngle(b._trueOffset, b.tilt.quaternion);
      } else {
        const rate = periodSec > 0 ? (Math.abs(timeScale) * 2 * Math.PI) / periodSec : 0;
        let trueAngle = null;
        if (id === "Earth") trueAngle = earthSpin;
        else if (b.data.W0 !== undefined) trueAngle = primeMeridianRad(b.data.W0, b.data.Wdot, simMs) + b.phi;
        b.mesh.rotation.y = stepSpin(b.spin, trueAngle, rate, spinSign * (timeScale < 0 ? -1 : 1), frameDt);
      }
      if (b.clouds) b.clouds.rotation.y = b.mesh.rotation.y + (nowMs / 1000) * 0.0008;

      const camToBody = Math.hypot(camera.position.x - rx, camera.position.y - ry, camera.position.z - rz);
      const px = (b.radius / Math.max(camToBody, 1e-12)) * (halfH / tanHalf);
      b.marker.visible = px < 3;

      tmp.set(sunRel.x - rx, sunRel.y - ry, sunRel.z - rz).normalize();
      b.sunDir.copy(tmp);
      if (b.ringSun) b.ringSun.value.copy(tmp).applyQuaternion(b.tiltInv);
      if (b.atmos) {
        b.atmos.scale.setScalar(b.radius * shellScale);
        b.atmos.material.uniforms.uSun.value.copy(tmp);
      }

      if (b.orbit) {
        b.orbit.position.set(-c[0], -c[1], -c[2]);
        const fade = id === fadeId ? smoothstep(0.05, 1.5, camLen) : 1;
        b.orbit.material.opacity = fade;
        b.orbit.visible = state.showOrbits && fade > 0.01;
        if (b.orbit.visible) updateTrail(b);
      }

      tmp.set(rx, ry, rz).project(camera);
      b.sx = ((tmp.x + 1) / 2) * window.innerWidth;
      b.sy = ((1 - tmp.y) / 2) * window.innerHeight;
      b.sr = px;
      const onScreen = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
      b.onScreen = onScreen;
      b.cd = camToBody;
    }

    for (const cr of Object.values(craft)) {
      const rx = cr.pos[0] - c[0];
      const ry = cr.pos[1] - c[1];
      const rz = cr.pos[2] - c[2];
      const visible = state.showMissions && cr.active;
      cr.line.position.set(-c[0], -c[1], -c[2]);
      const precision = 1.2e-4 * Math.max(0.1, distanceAU(cr.pos));
      const craftFade = state.focus === cr.data.id ? smoothstep(precision, precision * 4, camLen) : 1;
      cr.line.material.opacity = craftFade;
      cr.line.visible = visible && state.showOrbits && craftFade > 0.01;
      if (cr.line.visible) updateCraftPath(cr);
      cr.marker.position.set(rx, ry, rz);
      cr.marker.visible = visible;
      tmp.set(rx, ry, rz).project(camera);
      cr.sx = ((tmp.x + 1) / 2) * window.innerWidth;
      cr.sy = ((1 - tmp.y) / 2) * window.innerHeight;
      cr.cd = Math.hypot(camera.position.x - rx, camera.position.y - ry, camera.position.z - rz);
      cr.onScreen = visible && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1;
    }
    placeLabels(bodies, craft, state);

    glow.position.copy(bodies.Sun.group.position);
    glow.scale.setScalar(bodies.Sun.radius * 7);
    sunLight.position.copy(bodies.Sun.group.position);
    const lit = isView(state.focus) ? null : focusCraft ? focusCraft : state.focus === "Moon" ? bodies.Earth : bodies[state.focus];
    const lightD = lit && lit.data.id !== "Sun" ? Math.max(0.39, distanceAU(lit.pos)) : 1;
    const wantI = SUN_INTENSITY * Math.pow(1 / lightD, 0.6);
    sunLight.intensity += (wantI - sunLight.intensity) * (1 - Math.exp(-3.6 * frameDt));

    for (const moon of MOONS) {
      const ring = moonRings[moon.id];
      const b = bodies[moon.id];
      const parent = bodies[moon.parent];
      ring.visible = state.showOrbits;
      if (!ring.visible) continue;
      ring.position.set(parent.pos[0] - c[0], parent.pos[1] - c[1], parent.pos[2] - c[2]);
      const dispDist = Math.hypot(
        b.pos[0] - parent.pos[0],
        b.pos[1] - parent.pos[1],
        b.pos[2] - parent.pos[2]
      );
      ring.scale.setScalar(dispDist || 1e-9);

      const stepMs = Math.min(6 * 3600000, Math.abs(moon.periodDays) * 0.05 * 86400000);
      const cur = b._trueOffset;
      const fut = moonOffset(moon.id, simMs + stepMs);
      const nx = cur[1] * fut[2] - cur[2] * fut[1];
      const ny = cur[2] * fut[0] - cur[0] * fut[2];
      const nz = cur[0] * fut[1] - cur[1] * fut[0];
      const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-12) ring.quaternion.setFromUnitVectors(UP, tmp.set(nx / nl, ny / nl, nz / nl));
    }

    sky.follow(camera.position);

    const arrivals = [];
    if (pulse.emitMs !== null) {
      const elapsed = (simMs - pulse.emitMs) / 1000;
      if (elapsed < pulse.prevElapsed || timeScale < 0) {
        pulse.end = "reversed";
        pulse.emitMs = null;
        pulse.mesh.visible = false;
      } else {
        pulse.radius = elapsed * C_AU_S;
        pulse.mesh.visible = true;
        pulse.mesh.position.set(-c[0], -c[1], -c[2]);
        pulse.mesh.scale.setScalar(Math.max(pulse.radius, 1e-9));
        for (const p of PLANETS) {
          const d = distanceAU(bodies[p.id].pos);
          if (!pulse.logged.has(p.id) && pulse.radius >= d) {
            const prevD = pulse.prevDist[p.id] ?? d;
            pulse.logged.add(p.id);
            arrivals.push({
              id: p.id,
              name: p.name,
              seconds: crossingSeconds(pulse.prevElapsed, elapsed, prevD, d, C_AU_S),
              au: d,
            });
          }
          pulse.prevDist[p.id] = d;
        }
        arrivals.sort((a, b) => a.seconds - b.seconds);
        pulse.prevElapsed = elapsed;
        if (pulse.radius > PULSE_MAX_AU) {
          pulse.end = "range";
          stopPulse();
        }
      }
    }

    return {
      arrivals,
      pulseRadius: pulse.emitMs === null ? null : pulse.radius,
      pulseEnd: pulse.emitMs === null ? pulse.end : null,
    };
  }

  function emitPulse(simMs) {
    pulse.emitMs = simMs;
    pulse.end = null;
    pulse.logged = new Set();
    pulse.radius = 0;
    pulse.prevElapsed = 0;
    pulse.prevDist = {};
    for (const p of PLANETS) pulse.prevDist[p.id] = distanceAU(bodies[p.id].pos);
  }

  function stopPulse() {
    pulse.emitMs = null;
    pulse.mesh.visible = false;
  }

  function setTrueScale(v) {
    const focused = Object.hasOwn(bodies, state.focus) ? bodies[state.focus] : null;
    const before = focused ? focused.radius : 0;
    state.trueScale = v;
    if (focused) {
      const after = displayRadius(focused.data);
      if (before > 0 && after > 0) camera.position.multiplyScalar(after / before);
    }
    controls.minDistance = minDistanceFor(state.focus);
  }

  const pick = (x, y) => pickBody(bodies, craft, x, y);

  let down = null;
  canvas.addEventListener("pointerdown", (e) => {
    down = e.isPrimary !== false && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
  });
  canvas.addEventListener("pointerup", (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
      const id = pick(e.clientX, e.clientY);
      if (id) onSelect(id);
    }
    down = null;
  });
  canvas.addEventListener("pointercancel", () => {
    down = null;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (e.buttons) return;
    state.hoverId = pick(e.clientX, e.clientY);
    canvas.style.cursor = state.hoverId ? "pointer" : "grab";
  });

  function diagnostics() {
    const gl = renderer.getContext();
    let gpu = "unknown";
    try {
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      if (ext) gpu = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    } catch {
      gpu = "unavailable";
    }
    return {
      gpu,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      degraded: state.degraded,
      textureMs: state.textureMs,
    };
  }

  function resize() {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener("resize", resize);
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    state.contextLost = true;
  });
  canvas.addEventListener("webglcontextrestored", () => {
    state.contextLost = false;
  });

  function render() {
    if (state.contextLost) return;
    camera.updateMatrixWorld();
    for (const id of Object.keys(bodies)) {
      const b = bodies[id];
      if (b.night) b.night.value.copy(b.sunDir).transformDirection(camera.matrixWorldInverse);
    }
    renderer.render(scene, camera);
  }

  return {
    state,
    bodies,
    craft,
    camera,
    controls,
    update,
    render,
    setFocus,
    emitPulse,
    stopPulse,
    getView: rig.getView,
    setView: rig.setView,
    setTrueScale,
    loadTextures,
    setMissions,
    loadMissions,
    setTextureQuality,
    textureTiers,
    diagnostics,
    pulse,
  };
}
