import * as THREE from "three";

export function eclipseDirection(earth, offset, radius) {
  const moon = new THREE.Vector3(...offset);
  const axis = new THREE.Vector3(...earth).add(moon).normalize();
  const closest = moon.clone().addScaledVector(axis, -moon.dot(axis));
  const depth = Math.sqrt(Math.max(0, radius * radius - closest.lengthSq()));
  return closest.addScaledVector(axis, -depth).normalize();
}

export function createCameraRig(camera, controls, state) {
  controls.enablePan = false;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");

  function reset() {
    controls.target.set(0, 0, 0);
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = true;
  }

  function fly(minimum, hold) {
    reset();
    controls.minDistance = minimum;
    state.trans = {
      from: state.center.slice(),
      t0: performance.now(),
      duration: reduced?.matches ? 0 : 1600,
      fromDist: camera.position.length(),
      direction: camera.position.clone().normalize(),
      hold,
    };
  }

  function update(target, distance, direction, now) {
    const flight = state.trans;
    if (flight) {
      const t = flight.duration ? THREE.MathUtils.clamp((now - flight.t0) / flight.duration, 0, 1) : 1;
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      state.center = target.map((x, i) => THREE.MathUtils.lerp(flight.from[i], x, e));
      if (direction) {
        const rotation = new THREE.Quaternion().setFromUnitVectors(flight.direction, direction);
        camera.position.copy(flight.direction).applyQuaternion(new THREE.Quaternion().slerp(rotation, e));
      }
      camera.position.setLength(Math.exp(THREE.MathUtils.lerp(Math.log(flight.fromDist), Math.log(distance), e)));
      if (t >= 1) state.trans = null;
    } else {
      state.center = target.slice();
    }
    controls.update();
    camera.updateMatrixWorld();
  }

  function getView() {
    const p = camera.position;
    const dist = p.length();
    if (!(dist > 0)) return null;
    return {
      az: THREE.MathUtils.radToDeg(Math.atan2(p.x, p.z)),
      el: THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(p.y / dist, -1, 1))),
      logDist: Math.log10(dist),
    };
  }

  function setView(v) {
    reset();
    const az = THREE.MathUtils.degToRad(v.az);
    const el = THREE.MathUtils.degToRad(v.el);
    const dist = THREE.MathUtils.clamp(10 ** v.logDist, controls.minDistance, controls.maxDistance);
    camera.position.set(dist * Math.cos(el) * Math.sin(az), dist * Math.sin(el), dist * Math.cos(el) * Math.cos(az));
    state.trans = null;
    controls.update();
  }

  return { fly, update, getView, setView };
}
