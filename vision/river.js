// Survey of the main ice channel in the Frost Peaks export (seed 2829908337).
// X, Z and room for lateral movement in metres. Take the wide side of the
// island at Z=200. The river mesh rises 2.5 cm per metre towards the north.
const FrostRiver = (() => {
  'use strict';
  const banks = [
    [80, 242, 2.4], [80, 228, 2.4], [82, 218, 2], [92, 212, 1.5],
    [108, 205, 3], [125, 194, 4], [139, 181, 4], [153, 170, 3],
    [161, 162, 2], [163, 152, 2], [171, 143, 2], [175, 132, 2.6],
    [173, 123, 2.3], [163, 113, 3], [145, 101, 5], [127, 89, 5],
    [109, 77, 5], [95, 67, 5], [90, 56, 5], [97, 44, 4],
    [105, 33, 2.1], [108, 22, 2.1], [112, 10, 3]
  ];
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const height = z => (256 - z) * .025;

  // Sample a Catmull-Rom spline once. Use arc length for the speedometer,
  // camera, gates and saved progress, even on the nearly horizontal bends.
  const path = [];
  let length = 0;
  for (let i = 1; i < banks.length; i++) {
    const a = banks[Math.max(0, i - 2)], b = banks[i - 1];
    const c = banks[i], d = banks[Math.min(banks.length - 1, i + 1)];
    for (let j = i === 1 ? 0 : 1; j <= 40; j++) {
      const t = j / 40;
      const [x, z, room] = b.map((v, k) =>
        v + .5 * t * ((c[k] - a[k]) + t * (2*a[k] - 5*v + 4*c[k] - d[k]
          + t * (3*(v - c[k]) + d[k] - a[k]))));
      const prev = path[path.length - 1];
      if (prev) length += Math.hypot(x - prev.x, z - prev.z);
      path.push({ x, z, room, distance: length });
    }
  }

  function center(distance) {
    let lo = 0, hi = path.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (path[mid].distance < distance) lo = mid;
      else hi = mid;
    }
    const a = path[lo], b = path[hi];
    const t = clamp((distance - a.distance) / (b.distance - a.distance), 0, 1);
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      room: a.room + (b.room - a.room) * t
    };
  }

  function sample(distance, offset = 0) {
    distance = clamp(distance, 0, length);
    const p = center(distance);
    const back = center(distance - 2), front = center(distance + 2);
    const yaw = Math.atan2(back.x - front.x, back.z - front.z);
    offset = clamp(offset, -p.room, p.room);
    const x = p.x + Math.cos(yaw) * offset;
    const z = p.z - Math.sin(yaw) * offset;
    return { x, y: height(z), z, yaw, distance, offset, room: p.room };
  }

  function restore(pose) {
    if (!Number.isFinite(pose?.distance) || !Number.isFinite(pose.offset)
      || pose.distance < 0 || pose.distance > length) return null;
    return sample(pose.distance, pose.offset);
  }

  function advance(pose, travel, steer) {
    const distance = clamp(pose.distance + travel, 0, length);
    return sample(distance, pose.offset - steer * (distance - pose.distance) * .32);
  }

  const stations = [
    [33, '冰川分汊'], [101, '雪林浅滩'], [163, '霜湾'], [228, '蓝冰峡谷'], [length - 10, '冰河源头']
  ];
  const route = {
    name: '雪山河谷', verb: '自动观测', ordered: true, auto: true,
    intro: '按住油门，左右微调，穿过 5 座观测门。',
    start: { id: 'camp', ...sample(0) },
    stops: stations.map(([distance, name], i) => ({
      ...sample(distance), id: 'river-' + (i + 1), name, radius: 7, river: true
    }))
  };
  function crossed(gate, x, z) {
    const dx = x - gate.x, dz = z - gate.z;
    const along = -dx * Math.sin(gate.yaw) - dz * Math.cos(gate.yaw);
    return along >= -.25 && along <= 4 && Math.hypot(dx, dz) <= gate.radius;
  }
  const trail = path.filter((_, i) => i % 10 === 0);
  return { route, length, height, sample, advance, restore, crossed, trail };
})();
if (typeof module === 'object') module.exports = FrostRiver;
