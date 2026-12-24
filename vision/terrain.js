// 雪山河谷地形接入（Vision PCG 原版导出，种子 2829908337）
// 地形放在驾驶区东侧的雪山带，不遮挡原有道路、冰湖与检查点玩法。
import { VisionPCG } from './VisionPCG.js';

const note = document.getElementById('terrain-loading');

async function loadTerrain() {
  // 等游戏主脚本把场景、相机、渲染器挂到 window.__polar 上
  for (let i = 0; i < 200 && !window.__polar; i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  if (!window.__polar) throw new Error('游戏场景未就绪');
  const { scene, camera, renderer } = window.__polar;

  if (note) {
    note.hidden = false;
    note.textContent = '正在加载雪山河谷地形（约30MB，手机流量下可能较慢）…';
  }

  const env = await VisionPCG.mount('world/world.json', { scene, camera, renderer }, {
    sky: false,        // 保留极夜天空与极光
    lights: false,     // 保留游戏原有月光与灯光
    fog: false,        // 保留游戏原有雾效
    toneMapping: false,
    reflect: false,    // 移动端性能克制，不开额外反射
    lod: true,
    detailBias: 0.8,
  });

  // 原包坐标：X/Z 均为 [0,256] 米。整体移到东侧并略放大，
  // 河谷朝向驾驶区，山体作为东岸雪山带。
  if (env.world) {
    env.world.position.set(148, -2, -318);
    env.world.scale.setScalar(1.15);
    env.world.rotation.y = Math.PI;
    env.world.position.x = 148 + 256 * 1.15;
    env.world.position.z = -318 + 256 * 1.15;
  }

  // 原版地形约2240万三角面，草/花/灌木占大半。手机上隐藏这三层，
  // 保留雪山、冰河、道路、松林与岩石，画面主体不变、帧率可控。
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 720;
  if (mobile && env.setLayerVisible) {
    for (const layer of ['Grass', 'Flowers', 'Bushes']) {
      try { env.setLayerVisible(layer, false); } catch {}
    }
  }

  window.__polarTerrainUpdate = (t) => { try { env.update(t); } catch {} };
  window.__polarTerrain = env;
  if (note) note.hidden = true;
}

loadTerrain().catch((err) => {
  console.warn('雪山河谷地形加载失败，游戏本体不受影响：', err);
  if (note) {
    note.hidden = false;
    note.textContent = '雪山河谷地形加载失败，游戏本体可正常游玩';
    setTimeout(() => { note.hidden = true; }, 6000);
  }
});
