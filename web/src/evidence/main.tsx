import { useEffect, useMemo, useState, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import type { Method, Point, Quality, Sample, State } from '../contract'
import { registerImages } from '../store/assets'
import NeighborView from '../views/NeighborView'
import { selectCenters } from './neighbors'
import './workbench.css'

const METHODS: Method[] = ['humap', 'umap', 'tsne']
const names = { humap: 'HUMAP', umap: 'UMAP', tsne: 't-SNE' }
const palette = ['#337c66', '#c8883b', '#667abd', '#b36177', '#839441', '#6eaaaf', '#986abb', '#bd7750', '#5d98c0', '#a29c74']
const fresh = (real = false): State => ({ mode: real ? 'pilot' : 'fixture', dataset: real ? 'fashion' : 'fixture', run: 'r1', method: real ? 'umap' : 'humap', k: 5,
  level: 0, path: [], selectedIds: null, focusId: null, activeClass: null, hoverId: null, colorMode: 'label', viewports: {} })
type Loaded = { base: string; samples: Sample[]; points: Partial<Record<Method, Point[]>>; quality: Quality[]; methods: Method[] }

function Plot({ method, points, samples, state, selected, locatedId, quality, onFocus, onBrush }: {
  method: Method; points?: Point[]; samples: Sample[]; state: State; selected: Set<string>; locatedId: string | null;
  quality: Quality[]; onFocus: (id: string) => void; onBrush: (ids: string[]) => void;
}) {
  const [drag, setDrag] = useState<{ start: [number, number]; end: [number, number] } | null>(null)
  const lookup = new Map(samples.map(s => [s.id, s.label]))
  const labels = [...new Set(samples.map(s => s.label))].sort()
  const errors = new Map(quality.filter(q => q.method === method && q.k === state.k).map(q => [q.id, q.error]))
  const scaled = useMemo(() => {
    if (!points?.length) return []
    const xs = points.map(p => p.x), ys = points.map(p => p.y)
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
    const scale = Math.min(340 / (maxX - minX || 1), 230 / (maxY - minY || 1))
    return points.map(p => ({ ...p, px: 190 + (p.x - (minX + maxX) / 2) * scale, py: 135 - (p.y - (minY + maxY) / 2) * scale }))
  }, [points])
  function position(event: PointerEvent<SVGSVGElement>): [number, number] {
    const svg = event.currentTarget
    const matrix = svg.getScreenCTM()!
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    return [point.x, point.y]
  }
  return <section className="plot-card"><header><h2>{names[method]}</h2><span>{points ? `${points.length} 个底层样本` : '等待交接'}</span></header>
    {!points ? <div className="unavailable">尚未提供真实 HUMAP 坐标与层级映射<br /><small>收到文件后运行数据准备命令即可接入底层核验</small></div>
      : <svg viewBox="0 0 380 270" role="img" aria-label={`${names[method]} 散点图，可点击或拖动框选`}
        onPointerDown={event => { if (event.button !== 0) return; const p = position(event); setDrag({ start: p, end: p }); event.currentTarget.setPointerCapture(event.pointerId) }}
        onPointerMove={event => { if (drag) setDrag({ ...drag, end: position(event) }) }}
        onPointerCancel={() => setDrag(null)}
        onPointerUp={event => {
          if (!drag) return
          const end = position(event), [x, y] = drag.start
          if (Math.hypot(end[0] - x, end[1] - y) < 4) {
            const near = scaled.map(p => ({ p, d: Math.hypot(p.px - x, p.py - y) })).sort((a, b) => a.d - b.d)[0]
            if (near && near.d < 9) onFocus(near.p.id)
          } else onBrush(scaled.filter(p => p.px >= Math.min(x, end[0]) && p.px <= Math.max(x, end[0]) &&
            p.py >= Math.min(y, end[1]) && p.py <= Math.max(y, end[1])).map(p => p.id))
          setDrag(null)
        }}>
        <path d="M18 252 H362 M18 252 V18" stroke="#e6ebe5" fill="none" />
        {scaled.map(p => <circle key={p.id} data-id={p.id} cx={p.px} cy={p.py} r={selected.has(p.id) ? 2.9 : 1.8}
          opacity={selected.has(p.id) ? .85 : .12} fill={state.colorMode === 'error' ? `hsl(${145 - 140 * (errors.get(p.id) ?? 0)} 48% 48%)` : palette[labels.indexOf(lookup.get(p.id) ?? '') % palette.length]}>
          <title>{p.id} · {lookup.get(p.id)} · 邻域误差 {errors.has(p.id) ? `${(errors.get(p.id)! * 100).toFixed(1)}%` : '未提供'}</title></circle>)}
        {scaled.filter(p => p.id === state.focusId || p.id === locatedId || p.id === state.hoverId).map(p => <g key={`focus-${p.id}`} pointerEvents="none">
          <circle cx={p.px} cy={p.py} r={p.id === state.focusId ? 7 : 10} fill="none" stroke={p.id === state.focusId ? '#152f25' : '#ce6441'} strokeWidth="2" />
          <text x={Math.min(p.px + 9, 255)} y={Math.max(p.py - 10, 14)} fontSize="9" fill="#172e24" paintOrder="stroke" stroke="#fff" strokeWidth="3">{p.id.replace('fashion-train-', '#')}</text>
        </g>)}
        {drag && <rect x={Math.min(drag.start[0], drag.end[0])} y={Math.min(drag.start[1], drag.end[1])}
          width={Math.abs(drag.start[0] - drag.end[0])} height={Math.abs(drag.start[1] - drag.end[1])} fill="#337c6622" stroke="#337c66" />}
      </svg>}
    <footer>点击设为中心 · 拖动框选 · 深色环为中心，橙色环为核验邻居</footer>
  </section>
}

function Workbench() {
  const [state, setState] = useState<State>(fresh())
  const [locatedId, setLocatedId] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const base = state.mode === 'fixture' ? '/fixture' : `/real/${state.mode}/${state.dataset}/${state.run}`
  useEffect(() => {
    let alive = true
    const controller = new AbortController()
    setLoaded(null); setError('')
    async function get(name: string) {
      const response = await fetch(`${base}/${name}.json`, { signal: controller.signal })
      if (!response.ok) throw new Error(`${name}.json 未就绪（${response.status}），请先运行 python tools/prepare_evidence.py`)
      return response.json()
    }
    async function load() {
      const samples: Sample[] = await get('samples')
      const info = base === '/fixture' ? null : await get('evidence-provenance')
      const methods: Method[] = info ? info.methods : METHODS
      if (info?.thumbnails === 'thumbnails.json') {
        const images = await get('thumbnails')
        if (alive) registerImages(base, images)
      }
      const points: Partial<Record<Method, Point[]>> = {}
      const quality: Quality[] = []
      await Promise.all(methods.map(async method => {
        const [coords, q] = await Promise.all([get(method === 'humap' ? 'levels' : method), get(`quality-${method}`)])
        points[method] = method === 'humap' ? coords.filter((p: { level: number }) => p.level === 0) : coords
        quality.push(...q)
      }))
      if (alive) setLoaded({ base, samples, methods, points, quality })
    }
    load().catch(reason => { if (alive) setError(String(reason)) })
    return () => { alive = false; controller.abort() }
  }, [base])
  const data = loaded?.base === base ? loaded : null
  const centers = useMemo(() => data ? selectCenters(data.samples, state.selectedIds, null, state.activeClass) : [], [data, state.selectedIds, state.activeClass])
  const selected = useMemo(() => new Set(centers), [centers])
  const labels = [...new Set(data?.samples.map(s => s.label))].sort()
  const patch = (update: Partial<State>) => setState(s => ({ ...s, ...update }))
  function focus(id: string) { patch({ focusId: id, hoverId: null }); setLocatedId(null); setQuery(id); setNotice('') }
  function exportState() {
    const blob = new Blob([JSON.stringify({ ...state, locatedId, evidenceVersion: 1 }, null, 2)], { type: 'application/json' })
    const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'state.json'; link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
    setNotice('已导出 state.json；请与本次截图和操作记录一起保存。')
  }
  async function importState(file?: File) {
    if (!file) return
    try {
      const value = JSON.parse(await file.text())
      if (!value || !['fixture', 'pilot'].includes(value.mode) ||
          value.dataset !== (value.mode === 'fixture' ? 'fixture' : 'fashion') || value.run !== 'r1' ||
          !METHODS.includes(value.method) || ![5, 15, 30].includes(value.k) || value.level !== 0 ||
          !Array.isArray(value.path) || value.path.length ||
          !(value.selectedIds === null || (Array.isArray(value.selectedIds) && value.selectedIds.every((id: unknown) => typeof id === 'string'))) ||
          !(value.focusId === null || typeof value.focusId === 'string') ||
          !(value.activeClass === null || typeof value.activeClass === 'string') || !['label', 'error'].includes(value.colorMode) ||
          !(value.locatedId == null || typeof value.locatedId === 'string')) throw new Error('状态格式无效，独立入口仅支持当前两套数据的 L0 状态')
      setState({ ...fresh(value.mode === 'pilot'), method: value.method, k: value.k, selectedIds: value.selectedIds,
        focusId: value.focusId, activeClass: value.activeClass, colorMode: value.colorMode })
      setLocatedId(value.locatedId ?? null); setQuery(value.focusId ?? ''); setNotice('已重放状态；请核对数据版本与证据中的哈希。')
    } catch (reason) { setNotice(`导入失败：${String(reason)}`) }
  }
  return <main className="workbench">
    <header className="masthead"><div className="wordmark"><span>H</span> HUMAP <b>/ EXPLORER</b></div><span className="module-label">近邻核验模块 · 独立联调入口</span></header>
    <div className="page-title"><div><p>PROJECTION QUALITY / EVIDENCE</p><h1>从二维印象，走向高维证据。</h1><span>固定一个中心样本，对照两列近邻、原图与双排名。</span></div>
      <span className={`dataset-badge ${state.mode === 'fixture' ? 'synthetic' : ''}`}>{state.mode === 'fixture' ? '模拟联调 · 禁作实验结论' : '真实数据 · Fashion-MNIST / 1,000'}</span></div>
    <section className="toolbar" aria-label="核验参数">
      <label>数据集<select value={state.mode} onChange={event => { setState(fresh(event.target.value === 'pilot')); setLocatedId(null); setQuery(''); setNotice('') }}><option value="fixture">模拟联调 · 96 点</option><option value="pilot">Fashion-MNIST · pilot</option></select></label>
      <label>核验方法<select value={state.method} onChange={event => { patch({ method: event.target.value as Method, hoverId: null }); setLocatedId(null) }}>{METHODS.map(m => <option key={m} value={m} disabled={!!data && !data.methods.includes(m)}>{names[m]}{data && !data.methods.includes(m) ? '（待交接）' : ''}</option>)}</select></label>
      <label>邻居数 k<select value={state.k} onChange={event => patch({ k: Number(event.target.value) as State['k'] })}>{[5, 15, 30].map(k => <option key={k}>{k}</option>)}</select></label>
      <label>中心点类别<select value={state.activeClass ?? ''} onChange={event => patch({ activeClass: event.target.value || null })}><option value="">全部类别</option>{labels.map(label => <option key={label}>{label}</option>)}</select></label>
      <label>散点着色<select value={state.colorMode} onChange={event => patch({ colorMode: event.target.value as State['colorMode'] })}><option value="label">类别</option><option value="error">邻域误差</option></select></label>
      <button onClick={() => { setState(fresh(state.mode === 'pilot')); setLocatedId(null); setQuery(''); setNotice('') }}>重置</button>
    </section>
    <div className="selection-bar"><span>当前统计范围 <b data-testid="selected-count">{centers.length}</b> / {data?.samples.length ?? '—'} 个中心点 · L0</span>
      <div><button onClick={() => patch({ selectedIds: null, activeClass: null })}>选择全部</button><button onClick={() => patch({ selectedIds: [] })}>清空选区</button><button onClick={() => state.focusId && patch({ selectedIds: [state.focusId], activeClass: null })} disabled={!state.focusId}>仅统计中心</button></div></div>
    {error ? <p role="alert" className="load-error">{error}</p> : !data ? <p role="status">正在加载投影数据…</p> : <>
      <div className="plots">{METHODS.map(method => <Plot key={`${base}/${method}`} method={method} points={data.points[method]} samples={data.samples}
        state={state} selected={selected} locatedId={locatedId} quality={data.quality} onFocus={focus} onBrush={ids => patch({ selectedIds: ids })} />)}</div>
      <div className="plot-legend">{state.colorMode === 'label' ? labels.map((label, i) => <span key={label}><i style={{ background: palette[i % palette.length] }} />{label}</span>) : <><i className="error-gradient" />邻域误差 0 → 1（1 − 共同近邻数 / k）</>}</div>
      <div className="focus-toolbar"><form onSubmit={event => { event.preventDefault(); if (data.samples.some(s => s.id === query.trim())) focus(query.trim()); else setNotice('未找到该样本 ID，请检查当前数据集。') }}>
        <label htmlFor="focus-id">固定中心 ID</label><input id="focus-id" value={query} onChange={event => setQuery(event.target.value)} placeholder={state.mode === 'fixture' ? '例如 M007' : '例如 fashion-train-00091'} list="sample-ids" />
        <datalist id="sample-ids">{data.samples.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</datalist><button type="submit">查看样本</button>
      </form><div><button onClick={exportState}>导出状态</button><label className="file-button">导入状态<input type="file" accept=".json" onChange={event => { void importState(event.target.files?.[0]); event.target.value = '' }} /></label></div></div>
      {notice && <p role="status" className="notice">{notice}</p>}
      <NeighborView state={state} actions={{ hover: id => patch({ hoverId: id }) }} onLocate={setLocatedId} inspectedId={locatedId} baseUrl={base} />
    </>}
    <footer className="page-footer">欧氏距离 · 排名排除自身 · 候选邻居来自完整数据集 · 本入口用于组件验收，主系统的层级导航由对应模块接入。</footer>
  </main>
}

createRoot(document.getElementById('root')!).render(<Workbench />)
