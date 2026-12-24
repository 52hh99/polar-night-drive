// 雪山河谷地形接入（Vision PCG 原版导出，种子 2829908337）
// V6.5 挪位：此前地形放在东侧 x[148,442]、z[-318,-24]，大面积压在
// 原地图地面（x[-390,390]、z[-390,775]）上面，用户实测反馈重叠。
// 现在整体挪到原地图北侧之外：x[-147,147]、z[-714,-420]，与原地面
// 北缘 z=-390 留30米间隔，不压道路、冰湖、营地与任何检查点
// （最北检查点 z=-262）。「去看雪山」观景点在 (0,-295) 朝北正对地形。
// geometry.bin 原文件约30MB，超过 GitHub 网页上传25MB上限，
// 改为 gzip 压缩 + Base64 分成8个文本分片存放，页面端下载后
// 解码、解压，逐字节还原原版二进制，再交给原加载器。
// V6.3 修复：分片并行下载+逐片重试+缓存、逐片解码、拦截匹配放宽。
// V6.4 修复「下载完失败」：解压不再只依赖 DecompressionStream——
// 部分安卓浏览器/WebView 缺它或缺 Blob.stream()，下载完就在解压阶段
// 失败；现在原生解压不可用/抛错时自动走内置 JS 解压兜底（inflate.js），
// 并校验完整性。手机端在挂载前就从清单里去掉草/花/灌木层，
// 不再先全量生成再隐藏，降低内存与 GPU 峰值。
import { VisionPCG } from './VisionPCG.js';
import { gunzip } from './inflate.js?v=6.5';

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
  // 最多3片同时下载/解码，避免8片文本同时占内存
  const chunks = new Array(PARTS.length);
  let next = 0;
  async function worker() {
    while (next < PARTS.length) {
      const i = next++;
      const text = await fetchPart(PARTS[i]);
      chunks[i] = decodePart(text);
      done++;
      setNote(`正在下载雪山河谷地形数据（${done}/${PARTS.length}，手机流量下可能较慢）…`);
    }
  }
  await Promise.all([worker(), worker(), worker()]);

  stage = '解压地形数据';
  setNote('正在解压雪山河谷地形数据…');
  // 先试浏览器原生解压；缺 DecompressionStream、缺 Blob.stream()
  // 或原生解压抛错时，自动走内置 JS 解压兜底，不再直接失败。
  const canNative = typeof DecompressionStream !== 'undefined' &&
    typeof Blob !== 'undefined' && Blob.prototype &&
    typeof Blob.prototype.stream === 'function' &&
    typeof ReadableStream !== 'undefined' &&
    typeof ReadableStream.prototype.pipeThrough === 'function';
  if (canNative) {
    try {
      const gz = new Blob(chunks);
      const stream = gz.stream().pipeThrough(new DecompressionStream('gzip'));
      const buffer = await new Response(stream).arrayBuffer();
      if (buffer.byteLength >= 1000000) { chunks.length = 0; return buffer; }
      throw new Error('原生解压结果不完整');
    } catch (err) {
      console.warn('原生解压失败，改用内置解压：', err);
    }
  }
  // 兜底：拼成一整块压缩数据后纯 JS 解压，带进度
  let total = 0;
  for (const c of chunks) total += c.length;
  const gzBytes = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < chunks.length; i++) {
    gzBytes.set(chunks[i], offset);
    offset += chunks[i].length;
    chunks[i] = null;
  }
  chunks.length = 0;
  const buffer = await gunzip(gzBytes, (p) => {
    setNote(`正在解压雪山河谷地形数据（${Math.round(p * 100)}%）…`);
  });
  if (buffer.byteLength < 1000000) throw new Error('地形数据不完整');
  return buffer;
}

function stripMobileLayers(manifest) {
  const drop = (key) => /^(grass|flowers|bushes)\//.test(key);
  for (const section of ['models', 'distant']) {
    if (!manifest[section]) continue;
    for (const key of Object.keys(manifest[section])) {
      if (drop(key)) delete manifest[section][key];
    }
  }
  for (const chunk of manifest.chunks || []) {
    if (chunk.instances) {
      for (const key of Object.keys(chunk.instances)) {
        if (drop(key)) delete chunk.instances[key];
      }
    }
    if (chunk.counts) {
      chunk.counts.grass = 0;
      chunk.counts.flowers = 0;
      chunk.counts.bushes = 0;
    }
  }
  if (manifest.scenery && manifest.scenery.instances) {
    for (const key of Object.keys(manifest.scenery.instances)) {
      if (drop(key)) delete manifest.scenery.instances[key];
    }
  }
  if (manifest.accents) {
    for (const key of Object.keys(manifest.accents)) {
      const layer = manifest.accents[key] && manifest.accents[key].layer;
      if (layer === 'Grass' || layer === 'Flowers' || layer === 'Bushes') {
        delete manifest.accents[key];
      }
    }
  }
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
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input
      : (input && typeof input.url === 'string') ? input.url
      : String(input || '');
    if (url.includes('geometry.bin')) {
      return new Response(geometry, {
        status: 200,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
    }
    const res = await realFetch(input, init);
    if (mobile && url.includes('world.json') && res.ok) {
      // 手机端挂载前就去掉草/花/灌木：原版这三层实例最多，
      // 先全量生成再隐藏会在挂载瞬间冲高内存/GPU。
      // 只改清单的 json() 结果，res.url 不变，加载器拼 geometry
      // 地址不受影响；雪山、冰河、松林、岩石主体保留。
      try {
        const manifest = await res.clone().json();
        stripMobileLayers(manifest);
        res.json = async () => manifest;
      } catch (err) {
        console.warn('手机端地形清单精简失败，按原清单加载：', err);
      }
    }
    return res;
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
      detailBias: mobile ? 0.3 : 0.8,
    });
  } finally {
    window.fetch = realFetch;
    geometry = null; // 释放30MB还原缓冲，加载器已持有自己的副本
  }

  // 原包坐标：X/Z 均为 [0,256] 米，放大1.15倍后边长294.4米。
  // rotation.y=π 时世界范围为 x[pos.x-294.4,pos.x]、z[pos.z-294.4,pos.z]。
  // pos=(147,-420) => x[-147.4,147]、z[-714.4,-420]，在原地图北侧之外。
  if (env.world) {
    env.world.scale.setScalar(1.15);
    env.world.rotation.y = Math.PI;
    env.world.position.set(147, -2, -420);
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
