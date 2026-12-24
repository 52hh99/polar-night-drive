// Keep Frost Peaks in its own coordinates so the exported LOD, culling,
// river grade and terrain samples all use the same camera space.
import * as THREE from 'three';
import { VisionPCG } from './VisionPCG.js?v=6.6-river';
import { transfer } from './world-data.js';

const manifest = new URL('../world/world.json', import.meta.url);

export async function loadValley({ camera, renderer, ice, course, makeLabel, mobile }, onProgress) {
  const root = new THREE.Group();
  root.name = '雪山河谷';
  root.visible = false;
  // mount() sets its cinematic FOV and pose. Keep those writes off the
  // live camera, including if the driver changes route during a download.
  const lodCamera = camera.clone();
  transfer.error = null;
  transfer.mobile = mobile;
  let stage = '读取地形配置';
  function progress(event) {
    stage = event.loaded === event.total ? '生成地形' : event.type === 'inflate' ? '地形解压' : '读取地形分片';
    onProgress(event);
  }
  transfer.addEventListener('progress', progress);
  transfer.addEventListener('inflate', progress);
  let env;
  try {
    env = await VisionPCG.mount(manifest.href, { scene: root, camera: lodCamera, renderer }, {
      sky: false, lights: false, fog: false, toneMapping: false, reflect: false,
      lod: true, detailBias: mobile ? 2 : 1.35
    });
    return prepare(root, env, { ice, course, makeLabel, mobile, camera, lodCamera });
  } catch (error) {
    env?.dispose();
    throw transfer.error ?? new Error(stage + '失败', { cause: error });
  } finally {
    transfer.removeEventListener('progress', progress);
    transfer.removeEventListener('inflate', progress);
    transfer.mobile = false;
  }
}

function prepare(root, env, { ice, course, makeLabel, mobile, camera, lodCamera }) {
  const rivers = [];
  const forest = [];
  const heights = new Float32Array(257 * 257);
  const materials = new Set();
  const tint = new THREE.Color(0x405978);
  env.world.traverse(obj => {
    if (!obj.isMesh) return;
    if (mobile) obj.castShadow = obj.receiveShadow = false;
    if (obj.isInstancedMesh && obj.name.startsWith('trees/')) forest.push(obj);
    if (obj.name === 'Rivers') {
      // Reuse the game's headlights, tyre contact, scan pulse and mirror.
      // The exported river triangles (not a flat lake) are the driving surface.
      obj.material = ice;
      rivers.push(obj);
      return;
    }
    if (obj.name === 'Terrain') {
      const p = obj.geometry.attributes.position;
      if (p.count === 129 * 129) {
        for (let i = 0; i < p.count; i++) heights[p.getZ(i) * 257 + p.getX(i)] = p.getY(i);
      }
    }
    if (obj.material.isMeshStandardMaterial) materials.add(obj.material);
  });
  if (!rivers.length) throw new Error('雪山河谷缺少冰河网格');
  for (const material of materials) material.color.multiply(tint);

  const stations = buildStations(root, course, makeLabel);
  let detailed;
  function update(time, quality, target, completed, showMarkers) {
    const fine = !mobile && (quality === 'ultra' || quality === 'high');
    if (detailed !== fine) {
      detailed = fine;
      for (const layer of ['Grass', 'Flowers', 'Bushes']) env.setLayerVisible(layer, fine);
    }
    camera.updateMatrixWorld();
    lodCamera.copy(camera, false);
    env.update(time);
    // The export groups pines into cells. Keep both LODs in each nearby
    // cell and skip whole groups beyond the visible stretch of river.
    const range = fine ? 185 : 83;
    for (const trees of forest) {
      if (!trees.count) continue;
      if (!trees.boundingSphere) trees.computeBoundingSphere();
      const { center, radius } = trees.boundingSphere;
      trees.visible = center.distanceToSquared(camera.position) < (range + radius) ** 2;
    }
    stations.update(time, target, completed, showMarkers);
  }

  // Don't let a low orbit clip through the bank while photographing the car.
  function fitCamera(camera, car) {
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const x = Math.round(car.x + (camera.x - car.x) * t);
      const z = Math.round(car.z + (camera.z - car.z) * t);
      if (x < 0 || x > 256 || z < 0 || z > 256) continue;
      const floor = Math.max(course.height(z), heights[z * 257 + x]) + .45;
      camera.y = Math.max(camera.y, car.y + .68 + (floor - car.y - .68) / t);
    }
  }
  return { root, env, rivers, update, fitCamera };
}

function buildStations(root, course, makeLabel) {
  const markers = new THREE.Group();
  markers.name = '冰河观测线';
  root.add(markers);
  const box = new THREE.BoxGeometry();
  const steel = new THREE.MeshStandardMaterial({ color: 0x244254, metalness: .38 });
  const stripe = new THREE.MeshBasicMaterial({ color: 0xffaa4e });
  const fixture = new THREE.Object3D();
  const posts = [], bands = [];

  // Paired reflectors mark the inside of bends without placing a crossbar
  // between the chase camera and the car when it passes an instrument.
  function part(list, p, side, y, width, height, depth) {
    const x = p.x + Math.cos(p.yaw) * side;
    const z = p.z - Math.sin(p.yaw) * side;
    fixture.position.set(x, course.height(z) + y, z);
    fixture.scale.set(width, height, depth);
    fixture.rotation.y = p.yaw;
    fixture.updateMatrix();
    list.push(fixture.matrix.clone());
  }
  function batch(list, material) {
    const mesh = new THREE.InstancedMesh(box, material, list.length);
    list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    markers.add(mesh);
  }
  for (let d = 7; d < course.length; d += 9) {
    if (course.route.stops.some(p => Math.abs(p.distance - d) < 4)) continue;
    const p = course.sample(d);
    for (const side of [-1, 1]) {
      const edge = side * (p.room + 1.7);
      part(posts, p, edge, .29, .085, .83, .085);
      part(bands, p, edge, .73, .097, .18, .097);
    }
  }
  const lights = course.route.stops.map((p, i) => {
    const lamp = new THREE.MeshBasicMaterial();
    const strips = [];
    for (const side of [-1, 1]) {
      const edge = side * (p.room + 1.85);
      part(posts, p, edge, .18, .62, .66, .62);
      part(posts, p, edge, 1.88, .26, 3.16, .28);
      part(bands, p, edge, .66, .28, .23, .31);
      part(strips, p, edge, 2.21, .31, 1.87, .32);
      part(strips, p, edge, 3.62, .34, .24, .35);
    }
    batch(strips, lamp);
    const label = makeLabel(160, 160, ctx => {
      ctx.fillStyle = '#0c2130'; ctx.fillRect(0, 0, 160, 160);
      ctx.strokeStyle = '#97ffe2'; ctx.lineWidth = 8; ctx.strokeRect(5, 5, 150, 150);
      ctx.fillStyle = '#f1ffff'; ctx.textAlign = 'center'; ctx.font = 'bold 96px monospace';
      ctx.fillText(String(i + 1).padStart(2, '0'), 80, 115);
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.22, 1.22), label);
    sign.position.set(p.x + Math.cos(p.yaw) * (p.room + 1.85), p.y + 2.36,
      p.z - Math.sin(p.yaw) * (p.room + 1.85));
    sign.rotation.y = p.yaw;
    sign.translateZ(.2);
    markers.add(sign);
    return { id: p.id, lamp };
  });
  batch(posts, steel);
  batch(bands, stripe);
  return {
    update(time, target, completed, visible) {
      markers.visible = visible;
      if (!visible) return;
      for (const { id, lamp } of lights) {
        if (id === target?.id) lamp.color.setRGB(.31, 2.4 + .6 * Math.sin(time * 3), 1.72);
        else lamp.color.setHex(completed.includes(id) ? 0x516675 : 0xffad57);
      }
    }
  };
}
