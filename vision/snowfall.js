// The soft foreground flakes run on the main game clock. The parent snow
// group also hides them inside the tunnel and during reflection passes.
function createPolarSnowfall(T, mobile) {
  'use strict';
  const COUNT = mobile ? 900 : 1800;
  const BOX = 90, HEIGHT = 42;

  // 柔边圆点贴图，避免雪花是生硬方块
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const texture = new T.CanvasTexture(c);

  const positions = new Float32Array(COUNT * 3);
  const speeds = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = (Math.random() - 0.5) * BOX;
    positions[i * 3 + 1] = Math.random() * HEIGHT;
    positions[i * 3 + 2] = (Math.random() - 0.5) * BOX;
    speeds[i] = 2.6 + Math.random() * 3.4;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  const mat = new T.PointsMaterial({
    size: 0.42,
    map: texture,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    sizeAttenuation: true,
    color: 0xf4faff,
  });
  const snow = new T.Points(geo, mat);
  snow.frustumCulled = false;
  snow.renderOrder = 5;
  snow.name = '飘雪';
  function update(camera, dt, t) {
    dt = Math.min(.05, dt);
    for (let i = 0; i < COUNT; i++) {
      let y = positions[i * 3 + 1] - speeds[i] * dt;
      if (y < 0) y += HEIGHT;
      positions[i * 3 + 1] = y;
      positions[i * 3] += (Math.sin(t * 0.9 + phases[i]) * 0.55 + 0.35) * dt;
      if (positions[i * 3] > BOX / 2) positions[i * 3] -= BOX;
      if (positions[i * 3] < -BOX / 2) positions[i * 3] += BOX;
    }
    geo.attributes.position.needsUpdate = true;
    // 雪盒跟随镜头，走到哪雪下到哪
    snow.position.set(camera.position.x, camera.position.y - 6, camera.position.z);
  }
  return { points: snow, update };
}
