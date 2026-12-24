// Run with node vision/river.test.cjs. No game server or GPU required.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const river = require('./river.js');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

// Exercise the actual v6 game rules. The standalone expedition.js is an
// earlier version and does not contain the pass, sprint or river.
const scripts = [...read('index.html').matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const game = vm.createContext({ FrostRiver: river });
for (const start of ['// Shared coordinates', '(function(root){']) {
  vm.runInContext(scripts.find(s => s.startsWith(start)), game);
}
const { routes, normalize, attempt } = game.Expedition;
assert.equal(Object.keys(routes).length, 6);
assert.equal(routes.valley, river.route);
for (const route of Object.values(routes)) {
  let ids = [];
  for (const stop of route.stops) {
    const result = attempt(route, ids, stop.x, stop.z, 0);
    assert.equal(result.reason, 'ok', route.name + ' · ' + stop.name);
    ids = result.ids;
  }
  assert.equal(ids.length, route.stops.length);
}
const testPose = { distance: 152.4, offset: .75 };
const resumed = normalize(routes.valley, { pose: testPose, ids: ['river-1', 'river-3'] });
assert.deepEqual(resumed.pose, river.sample(152.4, .75));
assert.equal(resumed.ids.join(','), 'river-1');
assert.equal(normalize(routes.pass, { pose: testPose }).pose, null);
assert.equal(normalize(routes.valley, { pose: { x: 7, z: 17, yaw: 0 } }).pose, null);
assert.equal(river.restore({ distance: Infinity, offset: 0 }), null);
assert.equal(river.restore({ distance: -1, offset: 0 }), null);
assert.equal(river.restore({ distance: 0, offset: -999 }).offset, -river.route.start.room);
assert.equal(river.advance(river.route.start, -2, 0).distance, 0);

// Even a full 120 ms simulation step on either edge must not miss a gate.
for (const steer of [-1, 0, 1]) {
  let p = river.route.start, ids = [];
  for (let step = 0; step < 200 && p.distance < river.length; step++) {
    p = river.advance(p, 19 * .12, steer);
    const result = attempt(routes.valley, ids, p.x, p.z, 19);
    if (result.reason === 'ok') ids = result.ids;
  }
  assert.equal(p.distance, river.length);
  assert.equal(ids.length, 5);
  assert.ok(river.advance(p, -2, steer).distance < p.distance);
}

const world = JSON.parse(read('world/world.json'));
assert.equal(world.recipe.template, 'frost-peaks');
assert.equal(world.recipe.seed, 2829908337);
const parts = Array.from({ length: 8 }, (_, i) => Buffer.from(read('world/geometry-' + (i + 1) + '.txt'), 'base64'));
const bytes = zlib.gunzipSync(Buffer.concat(parts));
assert.equal(bytes.byteLength, 30571532);

// Index the actual river triangles by metre. A height-field check alone
// would miss the island and both sides of any bend at the same elevation.
const cells = new Map();
for (const chunk of world.chunks) {
  const { offset, length } = chunk.surfaces.Rivers.position;
  const positions = new Float32Array(bytes.buffer, bytes.byteOffset + offset, length);
  for (let i = 0; i < length; i += 9) {
    const tri = [];
    for (let j = i; j < i + 9; j += 3) {
      const x = positions[j], z = positions[j + 2];
      assert.ok(Math.abs(positions[j + 1] - river.height(z)) < .00001);
      tri.push([x, z]);
    }
    const xs = tri.map(p => Math.floor(p[0])), zs = tri.map(p => Math.floor(p[1]));
    for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
      for (let z = Math.min(...zs); z <= Math.max(...zs); z++) {
        const key = x + ',' + z;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(tri);
      }
    }
  }
}
function onIce(x, z) {
  const tris = cells.get(Math.floor(x) + ',' + Math.floor(z)) || [];
  return tris.some(tri => {
    const sides = tri.map(([u, v], i) => {
      const [a, b] = tri[(i + 1) % 3];
      return (x - u) * (b - v) - (z - v) * (a - u);
    });
    return Math.min(...sides) >= -.00001 || Math.max(...sides) <= .00001;
  });
}
for (let d = 0; d <= river.length; d += .25) {
  const p = river.sample(d);
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
  for (const lateral of [-p.room - 1.04, 0, p.room + 1.04]) {
    for (const forward of [-2.34, 0, 2.34]) {
      const x = p.x + lateral * cos - forward * sin;
      const z = p.z - lateral * sin - forward * cos;
      assert.ok(onIce(x, z), `Off ice at ${d} m · X ${x}, Z ${z}`);
    }
  }
}
console.log('PASS: Frost Peaks geometry, 326 m ice corridor, five gates, save isolation and six routes');
