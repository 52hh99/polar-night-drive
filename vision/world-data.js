// Local adapter for the two resources requested by this Vision PCG export.
// All unrelated fetches, including window.fetch itself, are left untouched.
import { gunzip } from './inflate.js';

const manifest = new URL('../world/world.json', import.meta.url);
const geometry = new URL('../world/geometry.bin', import.meta.url);
const parts = 8;
const partURL = number => new URL(`geometry-${number}.txt`, geometry);
export const transfer = new EventTarget();

async function openCache() {
  // Cache Storage can be disabled in private browsing. The single-file
  // build already contains the parts and provides its own local fetch.
  if (fetch !== globalThis.fetch) return;
  try { return await globalThis.caches?.open('polar-terrain-v1'); } catch {}
}

function decode(text) {
  // Reject incomplete Base64 quartets and HTML fallback pages before caching them.
  if (!text.length || text.length % 4) throw new Error('分片不完整');
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function readPart(number, cache) {
  const url = partURL(number);
  if (cache) {
    try {
      const hit = await cache.match(url);
      if (hit) return decode((await hit.text()).trim());
    } catch {} // A corrupt cache entry can be replaced by a fresh download.
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, attempt * 400));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(url, { signal: controller.signal, cache: attempt ? 'reload' : 'default' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const text = (await response.text()).trim();
      const bytes = decode(text);
      if (cache) {
        try { await cache.put(url, new Response(text)); } catch {}
      }
      return bytes;
    } catch (cause) {
      if (attempt === 3) throw new Error(`地形分片 ${number} 下载失败`, { cause });
    } finally {
      clearTimeout(timer);
    }
  }
}

// Discard the densest layers before the mobile renderer allocates their meshes.
// Only change this request's parsed copy, leaving the full desktop file intact.
function stripMobileLayers(data) {
  const trim = group => {
    for (const key of Object.keys(group ?? {})) {
      if (/^(grass|flowers|bushes)\//.test(key)) delete group[key];
    }
  };
  trim(data.models);
  trim(data.distant);
  trim(data.scenery?.instances);
  for (const chunk of data.chunks) {
    trim(chunk.instances);
    if (chunk.counts) Object.assign(chunk.counts, { grass: 0, flowers: 0, bushes: 0 });
  }
  for (const [key, accent] of Object.entries(data.accents ?? {})) {
    if (['Grass', 'Flowers', 'Bushes'].includes(accent?.layer)) delete data.accents[key];
  }
  return data;
}

async function decompress(chunks) {
  // Feed the native decoder directly, without requiring Blob.stream().
  // Some embedded WebViews expose the constructor but fail during decoding.
  if (typeof DecompressionStream === 'function' && typeof ReadableStream === 'function') {
    try {
      const source = new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        }
      });
      const stream = source.pipeThrough(new DecompressionStream('gzip'));
      const data = await new Response(stream).arrayBuffer();
      if (data.byteLength === 30571532) return data;
    } catch {} // Fall through to the bundled gzip decoder with the same parts.
  }
  const compressed = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    compressed.set(chunk, offset);
    offset += chunk.length;
  }
  chunks.length = 0;
  return gunzip(compressed, fraction => {
    transfer.dispatchEvent(new ProgressEvent('inflate', { loaded: Math.round(fraction * 100), total: 100 }));
  });
}

async function readGeometry() {
  transfer.error = null;
  const cache = await openCache();
  const chunks = [];
  // Each part ends at a complete Base64 quartet. Decode pairs as they arrive,
  // never retaining the whole 19 MB text or downloading it a second time.
  try {
    for (let n = 1; n <= parts; n += 2) {
      const pair = await Promise.all([readPart(n, cache), readPart(n + 1, cache)]);
      chunks.push(...pair);
      transfer.dispatchEvent(new ProgressEvent('progress', { loaded: chunks.length, total: parts }));
    }
  } catch (error) {
    transfer.error = error;
    throw error;
  }
  try {
    const data = await decompress(chunks);
    if (data.byteLength !== 30571532) throw new Error('地形数据不完整');
    return data;
  } catch (cause) {
    // The complete file failed its check. A new attempt needs fresh parts.
    if (cache) {
      await Promise.all(Array.from({ length: parts }, (_, i) => cache.delete(partURL(i + 1)).catch(() => {})));
    }
    transfer.error = new Error('地形解压失败', { cause });
    throw transfer.error;
  }
}

export function fetchWorld(input, init) {
  const url = new URL(input.url ?? input, document.baseURI);
  url.search = url.hash = '';
  if (url.href === geometry.href) {
    // The exporter only asks for ok, status and arrayBuffer(). Deliver the
    // decoded buffer directly instead of copying another 30 MB on a phone.
    return { ok: true, status: 200, url: url.href, arrayBuffer: readGeometry };
  }
  if (transfer.mobile && url.href === manifest.href) {
    return fetch(input, init).then(async response => {
      if (!response.ok) return response;
      // The export reads the body as text. Rebuild it so all response readers
      // see the same content, preserving the URL used to resolve geometry.bin.
      const data = stripMobileLayers(await response.json());
      const trimmed = new Response(JSON.stringify(data), {
        headers: { 'Content-Type': 'application/json' }
      });
      return Object.defineProperty(trimmed, 'url', { value: response.url || url.href });
    });
  }
  return fetch(input, init);
}
