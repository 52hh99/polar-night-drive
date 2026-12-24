// 雪山河谷地形接入（Vision PCG 原版导出，种子 2829908337）
// 地形放在驾驶区东侧的雪山带，不遮挡原有道路、冰湖与检查点玩法。
// geometry.bin 原文件约30MB，超过 GitHub 网页上传25MB上限，
// 改为 gzip 压缩 + Base64 分成8个文本分片存放，页面端下载后
// 拼接、解码、解压，逐字节还原原版二进制，再交给原加载器。
import { VisionPCG } from './VisionPCG.js';

const note = document.getElementById('terrain-loading');
const PARTS = Array.from({ length: 8 }, (_, i) => `world/geometry-${i + 1}.txt`);

function setNote(text) {
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

async function restoreGeometry() {
  // 1) 下载8个分片（合计约19MB文本）
  let b64 = '';
  for (let i = 0; i < PARTS.length; i++) {
    setNote(`正在下载雪山河谷地形数据（${i + 1}/${PARTS.length}，手机流量下可能较慢）…`);
    const res = await fetch(PARTS[i]);
    if (!res.ok) throw new Error(`地形分片下载失败：${PARTS[i]}（${res.status}）`);
    b64 += (await res.text()).replace(/\s+/g, '');
  }

  // 2) Base64 解码成 gzip 字节（分块解码，避免大字符串一次处理卡顿）
  setNote('正在解压雪山河谷地形数据…');
  const chunks = [];
  const STEP = 4 * 1024 * 1024; // 4MB一段，且是4的倍数
  for (let i = 0; i < b64.length; i += STEP) {
    const bin = atob(b64.slice(i, i + STEP));
    const bytes = new Uint8Array(bin.length);
    for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
    chunks.push(bytes);
  }
  b64 = '';
  const gz = new Blob(chunks);

  // 3) gzip 解压还原原版 geometry.bin
  // DecompressionStream：安卓 Chrome 80+、iOS Safari 16.4+ 支持；
  // 不支持的旧浏览器会走加载失败提示，游戏本体不受影响。
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持解压地形数据');
  }
  const stream = gz.stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  return buffer;
}

async function loadTerrain() {
  // 等游戏主脚本把场景、相机、渲染器挂到 window.__polar 上
  for (let i = 0; i < 200 && !window.__polar; i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  if (!window.__polar) throw new Error('游戏场景未就绪');
  const { scene, camera, renderer } = window.__polar;

  const geometry = await restoreGeometry();
  setNote('正在生成雪山河谷地形…');

  // 原加载器会按相对路径 fetch geometry.bin，这里拦截该请求，
  // 把还原好的原版二进制直接交给它，其余请求原样放行。
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.endsWith('geometry.bin')) {
      return Promise.resolve(new Response(geometry.slice(0), {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      }));
    }
    return realFetch(input, init);
  };

  let env;
  try {
    env = await VisionPCG.mount('world/world.json', { scene, camera, renderer }, {
      sky: false,        // 保留极夜天空与极光
      lights: false,     // 保留游戏原有月光与灯光
      fog: false,        // 保留游戏原有雾效
      toneMapping: false,
      reflect: false,    // 移动端性能克制，不开额外反射
      lod: true,
      detailBias: 0.8,
    });
  } finally {
    window.fetch = realFetch;
  }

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
