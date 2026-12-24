// 雪山河谷地形接入（Vision PCG 原版导出，种子 2829908337）
// 地形放在驾驶区东侧的雪山带，不遮挡原有道路、冰湖与检查点玩法。
// geometry.bin 原文件约30MB，超过 GitHub 网页上传25MB上限，
// 改为 gzip 压缩 + Base64 分成8个文本分片存放，页面端下载后
// 解码、解压，逐字节还原原版二进制，再交给原加载器。
// V6.3 修复手机端加载失败：分片并行下载+逐片重试+缓存、
// 逐片解码降低内存峰值、拦截匹配放宽、手机端降层级与阴影、
// 每一步失败给出可区分的中文提示并可点按重试。
import { VisionPCG } from './VisionPCG.js';

const note = document.getElementById('terrain-loading');
const PARTS = Array.from({ length: 8 }, (_, i) => `world/geometry-${i + 1}.txt`);
const CACHE_NAME = 'polar-terrain-v1';
let stage = '准备';

function setNote(text) {
  if (!note) return;
  note.hidden = false;
  note.textContent = text;
}

async function fetchPart(url) {
  // 先查缓存：下过的分片不重复下载，弱网重试也快
  let cache = null;
  try { cache = await caches.open(CACHE_NAME); } catch {}
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) return await hit.text();
    } catch {}
  }
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (cache) {
        try { await cache.put(url, new Response(text)); } catch {}
      }
      return text;
    } catch (err) {
      lastErr = err;
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw new Error(`分片 ${url} 下载失败（${lastErr && lastErr.message}）`);
}

function decodePart(text) {
  // 每个分片长度都是4的倍数，可独立解码，解完即释放文本，降低内存峰值
  const clean = text.replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let j = 0; j < bin.length; j++) bytes[j] = bin.charCodeAt(j);
  return bytes;
}

async function restoreGeometry() {
  stage = '下载地形数据';
  let done = 0;
  setNote(`正在下载雪山河谷地形数据（0/${PARTS.length}，手机流量下可能较慢）…`);
  const chunks = await Promise.all(PARTS.map(async (url) => {
    const text = await fetchPart(url);
    const bytes = decodePart(text);
    done++;
    setNote(`正在下载雪山河谷地形数据（${done}/${PARTS.length}，手机流量下可能较慢）…`);
    return bytes;
  }));

  stage = '解压地形数据';
  setNote('正在解压雪山河谷地形数据…');
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持解压地形数据，请用最新版 Chrome 打开');
  }
  const gz = new Blob(chunks);
  chunks.length = 0;
  const stream = gz.stream().pipeThrough(new DecompressionStream('gzip'));
  const buffer = await new Response(stream).arrayBuffer();
  if (buffer.byteLength < 1000000) throw new Error('地形数据不完整');
  return buffer;
}

async function loadTerrain() {
  stage = '等待游戏场景';
  for (let i = 0; i < 200 && !window.__polar; i++) {
    await new Promise(r => setTimeout(r, 100));
  }
  if (!window.__polar) throw new Error('游戏场景未就绪');
  const { scene, camera, renderer } = window.__polar;
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 720;

  let geometry = await restoreGeometry();
  stage = '生成地形';
  setNote('正在生成雪山河谷地形…');

  // 原加载器会按相对路径 fetch geometry.bin，这里拦截该请求，
  // 把还原好的原版二进制直接交给它，其余请求原样放行。
  // 匹配放宽到包含 geometry.bin，带查询参数也能拦住。
  // 注意原加载器传的是 URL 对象（fetch(new URL(...)))，不是字符串，
  // 旧版只认字符串和 Request，导致请求漏到线上不存在的
  // geometry.bin 返回404——这就是手机端加载失败的真因。
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input
      : (input && typeof input.url === 'string') ? input.url
      : String(input || '');
    if (url.includes('geometry.bin')) {
      return Promise.resolve(new Response(geometry, {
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
      detailBias: mobile ? 0.45 : 0.8,
    });
  } finally {
    window.fetch = realFetch;
    geometry = null; // 释放30MB还原缓冲，加载器已持有自己的副本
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

  // 原版地形约2240万三角面，草/花/灌木占大半。手机上隐藏这三层
  // 并释放其几何、关地形阴影，保留雪山、冰河、道路、松林与岩石。
  if (mobile) {
    if (env.setLayerVisible) {
      for (const layer of ['Grass', 'Flowers', 'Bushes']) {
        try { env.setLayerVisible(layer, false); } catch {}
      }
    }
    if (env.world) {
      env.world.traverse((obj) => {
        obj.castShadow = false;
        obj.receiveShadow = false;
        const layer = obj.userData && obj.userData.layer;
        if (layer === 'Grass' || layer === 'Flowers' || layer === 'Bushes') {
          obj.visible = false;
          if (obj.geometry) obj.geometry.dispose();
        }
      });
    }
    try {
      if (renderer.getPixelRatio() > 1.5) renderer.setPixelRatio(1.5);
    } catch {}
  }

  window.__polarTerrainUpdate = (t) => { try { env.update(t); } catch {} };
  window.__polarTerrain = env;
  if (note) note.hidden = true;
}

function start() {
  loadTerrain().catch((err) => {
    console.warn('雪山河谷地形加载失败，游戏本体不受影响：', err);
    if (note) {
      note.hidden = false;
      note.style.pointerEvents = 'auto';
      note.textContent = `雪山地形加载失败（${stage}阶段：${(err && err.message) || err}），点这里重试`;
      note.onclick = () => { note.onclick = null; note.style.pointerEvents = 'none'; start(); };
    }
  });
}

start();
