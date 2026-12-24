import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fetchWorld, transfer } from './world-data.js';

// The browser supplies these two APIs to the loader. The fixtures live in
// a subdirectory, just like a GitHub Pages project under /polar-night-drive/.
globalThis.document = { baseURI: new URL('../index.html', import.meta.url).href };
globalThis.ProgressEvent ??= class extends Event {
  constructor(type, progress) { super(type); Object.assign(this, progress); }
};
const geometry = new URL('../world/geometry.bin', import.meta.url);
const decode = response => response.arrayBuffer();

test('only the local exported geometry URL is handled specially', async t => {
  const other = 'https://example.invalid/other/geometry.bin';
  const native = t.mock.method(globalThis, 'fetch', async () => new Response('other'));
  assert.equal(await (await fetchWorld(other)).text(), 'other');
  assert.equal(native.mock.calls[0].arguments[0], other);
});

test('retry failed parts, keep successful downloads and handle a cache-busting URL', async t => {
  const store = new Map();
  const storage = {
    match: async url => store.has(url.href) ? new Response(store.get(url.href)) : undefined,
    put: async (url, response) => store.set(url.href, await response.text()),
    delete: async url => store.delete(url.href)
  };
  const original = globalThis.caches;
  globalThis.caches = { open: async () => storage };
  t.after(() => {
    if (original) globalThis.caches = original;
    else delete globalThis.caches;
  });
  let fail = true;
  const loaded = [];
  const requests = Array(9).fill(0);
  const native = t.mock.method(globalThis, 'fetch', async url => {
    const n = Number(url.pathname.match(/\/world\/geometry-([1-8])\.txt$/)[1]);
    requests[n]++;
    if ((n === 2 && requests[n] === 1) || (n === 3 && fail)) {
      return new Response('', { status: 503 });
    }
    return new Response(await readFile(url));
  });
  await assert.rejects(decode(fetchWorld(new URL('?v=1', geometry))));
  assert.equal(transfer.error.message, '地形分片 3 下载失败');
  assert.deepEqual(requests.slice(1, 5), [1, 2, 4, 1]);
  fail = false;
  const track = event => loaded.push(event.loaded);
  transfer.addEventListener('progress', track);
  try {
    const buffer = await decode(fetchWorld(new Request(geometry)));
    assert.equal(buffer.byteLength, 30571532);
    assert.deepEqual(loaded, [2, 4, 6, 8]);
    assert.deepEqual(requests.slice(1), [1, 2, 5, 1, 1, 1, 1, 1]);
    assert.equal(store.size, 8);
    assert.equal(transfer.error, null);
    assert.equal(globalThis.fetch, native);
  } finally {
    transfer.removeEventListener('progress', track);
  }
});

test('mobile removes dense foliage from the manifest before mounting', async t => {
  const manifest = new URL('world.json', geometry);
  const original = await readFile(manifest);
  t.mock.method(globalThis, 'fetch', async () => Object.defineProperty(
    new Response(original), 'url', { value: manifest.href }
  ));
  transfer.mobile = true;
  t.after(() => { transfer.mobile = false; });
  const response = await fetchWorld(manifest);
  assert.equal(response.url, manifest.href);
  const mobile = JSON.parse(await response.text());
  assert.deepEqual(await (await fetchWorld(manifest)).json(), mobile);
  for (const chunk of mobile.chunks) {
    assert.equal(chunk.counts.bushes + chunk.counts.grass + chunk.counts.flowers, 0);
    assert.ok(chunk.counts.trees > 0 && chunk.surfaces.Rivers);
    assert.ok(!Object.keys(chunk.instances).some(key => /^(grass|flowers|bushes)\//.test(key)));
  }
  transfer.mobile = false;
  const full = await (await fetchWorld(manifest)).json();
  assert.ok(full.chunks.every(chunk => chunk.counts.grass > 0));
  assert.ok(Object.keys(full.models).length > Object.keys(mobile.models).length);
});

test('the bundled decoder handles a missing or broken native decoder without redownloading', async t => {
  const original = globalThis.DecompressionStream;
  t.after(() => { globalThis.DecompressionStream = original; });
  const native = t.mock.method(globalThis, 'fetch', async url => new Response(await readFile(url)));
  const expected = await decode(fetchWorld(geometry));
  for (const unsupported of [undefined, class BrokenDecoder { constructor() { throw new Error('unsupported'); } }]) {
    const count = native.mock.callCount();
    globalThis.DecompressionStream = unsupported;
    const events = [];
    const progress = event => events.push(event.loaded);
    transfer.addEventListener('inflate', progress);
    try {
      const actual = await decode(fetchWorld(geometry));
      assert.equal(Buffer.compare(Buffer.from(actual), Buffer.from(expected)), 0);
      assert.equal(native.mock.callCount() - count, 8);
      assert.equal(events.at(-1), 100);
    } finally {
      transfer.removeEventListener('inflate', progress);
    }
  }
});
