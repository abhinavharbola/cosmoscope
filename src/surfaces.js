import * as THREE from "three";
import { patchShadow } from "./materials.js";

export function bindSurface(body, maps, bumpScale = 0.9, eclipse, patched, degraded = false) {
  const mat = body.mesh.material;
  const previous = body.maps || {};
  body.maps = maps;
  mat.map = maps.map;
  mat.color.set(0xffffff);
  mat.needsUpdate = true;
  if (body.data.id !== "Sun") {
    mat.bumpMap = maps.bump || null;
    mat.bumpScale = bumpScale;
    mat.roughnessMap = maps.rough || null;
    mat.roughness = maps.rough ? 1 : 0.95;
    mat.emissiveMap = maps.lights || null;
    mat.emissive.set(maps.lights ? 0xffffff : 0);
    mat.emissiveIntensity = maps.lights ? 1.5 : 0;
    body.night = maps.lights ? { value: new THREE.Vector3(0, 0, 1) } : null;
    if (!degraded && (body.night || eclipse)) {
      patchShadow(mat, body.night, eclipse);
      patched.add(mat);
    } else if (patched.delete(mat)) {
      mat.customProgramCacheKey = () => "plain";
      mat.onBeforeCompile = () => {};
    }
  }

  if (maps.clouds || maps.cloudMask) {
    if (!body.clouds) {
      const cloud = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 1 });
      if (eclipse && !degraded) {
        patchShadow(cloud, null, eclipse);
        patched.add(cloud);
      }
      body.clouds = new THREE.Mesh(new THREE.SphereGeometry(1.012, 96, 64), cloud);
      body.tilt.add(body.clouds);
    }
    const cloud = body.clouds.material;
    cloud.map = maps.clouds || null;
    cloud.alphaMap = maps.cloudMask || null;
    cloud.needsUpdate = true;
  } else if (body.clouds) {
    body.tilt.remove(body.clouds);
    patched.delete(body.clouds.material);
    body.clouds.material.dispose();
    body.clouds.geometry.dispose();
    body.clouds = null;
  }

  const retained = new Set(Object.values(maps));
  for (const texture of new Set(Object.values(previous))) {
    if (!retained.has(texture)) texture?.dispose();
  }
}
