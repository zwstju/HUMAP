// Build a self-contained offline check without taking over web/App.tsx.
const fs = require('node:fs')
const path = require('node:path')
const {buildSync} = require('esbuild')
const root = path.resolve(__dirname, '../..')
const read = (dir, name) => JSON.parse(fs.readFileSync(path.join(dir, name+'.json'), 'utf8'))
const [out = 'dist/index.html', ...batches] = process.argv.slice(2)
const data = []
function load(name, input, result, baseline) {
  const manifest = read(input, 'manifest')
  const samples = read(input, 'samples')
  const ids = new Set(samples.map(s => s.id))
  if (manifest.n !== ids.size || ids.size !== samples.length) throw Error('样本数不符')
  const fixture = name === 'fixture'
  if (Boolean(manifest.synthetic) !== fixture) throw Error('数据来源不匹配')
  const [mode, dataset, run] = fixture ? ['fixture','fixture','fixture'] : name.split('/')
  if (!fixture && dataset !== manifest.dataset) throw Error('数据集名称不匹配')
  const obj = { mode, dataset, run, manifest, samples, levels: read(result,'levels'),
    hierarchy: read(result,'hierarchy'), representatives: fixture ? {} : read(result,'humap-run').representative_ids }
  for (const method of ['umap','tsne']) {
    if (!fs.existsSync(path.join(baseline,method+'.json'))) continue
    const points = read(baseline, method)
    if (points.length !== ids.size || new Set(points.map(p=>p.id)).size !== ids.size ||
        points.some(p=>!ids.has(p.id) || !Number.isFinite(p.x) || !Number.isFinite(p.y)))
      throw Error(method+' 底层坐标与样本 ID 不匹配')
    obj[method] = points
  }
  data.push(obj)
}
const fixture = path.join(root,'web/public/fixture')
load('fixture',fixture,fixture,fixture)
for (const name of batches) {
  if (!/^(pilot|main)\/(fashion|mnist|pbmc)\/[\w.-]+$/.test(name)) throw Error('批次示例 main/fashion/r1')
  const [mode, dataset] = name.split('/')
  const input = path.join(root, 'data', mode, dataset)
  const result = path.join(root, 'results', name)
  load(name, input, result, result)
}
const bundle = buildSync({
  absWorkingDir: __dirname, entryPoints:['preview.tsx'], bundle:true, minify:true,
  nodePaths:[path.join(__dirname, 'node_modules')], write:false, outdir:'dist', jsx:'automatic',
  define:{ 'process.env.NODE_ENV': '"production"' },
})
const code = ext => bundle.outputFiles.find(f=>f.path.endsWith(ext)).text
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HUMAP 层级导航 · 模拟联调</title><style>${code('css')}</style>
<div id="root"></div><script type="application/json" id="data">${JSON.stringify(data).replaceAll('<','\\u003c')}</script>
<script>${code('js').replace(/<\/script/gi,'<\\/script')}</script></html>`
fs.mkdirSync(path.dirname(out),{recursive:true})
fs.writeFileSync(out, html)
console.log(out,data.map(d=>d.dataset+' '+d.samples.length))
