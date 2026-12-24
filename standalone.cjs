// Build a self-contained copy that can start at file:// without a local server.
// Run: node standalone.cjs ../PolarNight-V6.6.html
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const output = process.argv[2];
if (!output || !output.endsWith('.html') || path.resolve(output) === path.join(__dirname, 'index.html')) {
  throw new Error('请指定离线副本的输出路径，例如 ../PolarNight-V6.6.html');
}

const files = ['world.json', ...Array.from({ length: 8 }, (_, i) => 'geometry-' + (i + 1) + '.txt')];
function scriptText(source) {
  if (/<\/script/i.test(source)) throw new Error('无法内嵌含 script 结束标签的资源');
  return source;
}
const world = files.map(file =>
  '<script type="application/octet-stream" id="' + file + '">' + scriptText(read('world/' + file)) + '</script>'
).join('\n');

// Give the ES modules stable bare import names. Relative imports cannot
// resolve against data: URLs. Only the asset reader sees the embedded files.
const imports = {};
for (const file of ['three-shim', 'ForestMaterials', 'VisionPCG', 'inflate', 'world-data', 'terrain']) {
  let source = read('vision/' + file + '.js')
    .replace(/from\s*'\.\/(ForestMaterials|VisionPCG|world-data|inflate)\.js(?:\?v=[\w.-]+)?'/g, "from '$1'")
    .replaceAll('import.meta.url', "new URL('vision/" + file + ".js', document.baseURI)");
  if (file === 'world-data') {
    source += `
async function fetch(input) {
  const url = new URL(input.url ?? input, document.baseURI);
  const file = url.pathname.split('/').pop();
  const asset = document.getElementById(file);
  if (!asset) throw new Error('缺少离线资源 ' + file);
  // The export resolves geometry.bin relative to the manifest response.
  return Object.defineProperty(new Response(asset.textContent), 'url', { value: url.href });
}`;
  }
  imports[file === 'three-shim' ? 'three' : file] =
    'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
}

const html = read('index.html')
  .replace(/<script type="importmap">.*?<\/script>/, () =>
    '<script type="importmap">' + JSON.stringify({ imports }) + '</script>')
  .replace(/<script src="\.\/(vision\/(?:river|snowfall)|scans-data-[123]|scans)\.js"><\/script>/g,
    (_, file) => '<script>' + scriptText(read(file + '.js')) + '</script>')
  .replace("import('./vision/terrain.js?v=6.6-river')", "import('terrain')")
  .replace("profile.selected:'pass'", "profile.selected:'valley'")
  .replace('正在准备雪山河谷 · 约 19 MB', '正在读取离线地形')
  .replace('<body>', () => '<body>' + world);
if (html.includes('<script src=') || !html.includes("import('terrain')")) {
  throw new Error('离线入口仍有外部脚本，请检查 index.html');
}
fs.writeFileSync(output, html);
console.log('离线版本已生成', output);
