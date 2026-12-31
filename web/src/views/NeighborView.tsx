import { useEffect, useMemo, useState } from 'react'
import type { Actions, Sample, State } from '../contract'
import { compareNeighbors, crossClassEvidence, indexNeighbors, selectCenters, type ComparedNeighbor, type NeighborIndex } from '../evidence/neighbors'
import SampleCard from './SampleCard'
import './NeighborView.css'
import { resource } from '../store/assets'

export type NeighborViewProps = {
  state: Pick<State, 'mode' | 'dataset' | 'run' | 'focusId' | 'method' | 'k' | 'selectedIds' | 'activeClass'>
  actions: Pick<Actions, 'hover'>
  baseUrl?: string
  /** Current hierarchy coverage as bottom-level IDs. null means all. */
  scopeIds?: string[] | null
  /** Locate a neighbor in all plots without calling focus() or replacing the center. */
  onLocate?: (id: string) => void
  /** Optional controlled neighbor ID for state.json replay. */
  inspectedId?: string | null
}
const statusText = { retained: '保留', lost: '丢失', introduced: '新增' }

export default function NeighborView(props: NeighborViewProps) {
  const { state } = props
  const base = (props.baseUrl ?? (state.mode === 'fixture' ? '/fixture' :
    `/real/${state.mode}/${state.dataset}/${state.run}`)).replace(/\/+$/, '')
  // Dataset/method changes unmount the old request and old preview immediately.
  return <NeighborPanel key={`${base}|${state.mode}|${state.dataset}|${state.run}|${state.method}`}
    {...props} baseUrl={base} />
}

function NeighborPanel({ state, actions, baseUrl = '/fixture', scopeIds = null, onLocate, inspectedId }: NeighborViewProps) {
  const [data, setData] = useState<{ samples: Sample[]; index: NeighborIndex } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [preview, setPreview] = useState<{ center: string; id: string } | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    setData(null); setError('')
    async function load(name: string) {
      const response = await resource(`${baseUrl}/${name}.json`, { signal: controller.signal })
      if (!response.ok) throw new Error(`${name}.json 读取失败（HTTP ${response.status}）`)
      return response.json()
    }
    Promise.all([load('samples'), load(`neighbors-${state.method}`)]).then(([samples, rows]) => {
      if (!alive) return
      if (!Array.isArray(samples) || samples.some(s => typeof s.id !== 'string' || typeof s.label !== 'string') ||
          new Set(samples.map(s => s.id)).size !== samples.length) throw new Error('样本表 ID 或类别无效')
      setData({ samples, index: indexNeighbors(rows, state.method) })
    }).catch((reason: unknown) => {
      if (alive) setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => { alive = false; controller.abort() }
  }, [baseUrl, state.method, attempt])

  const centers = useMemo(() => data ? selectCenters(data.samples, state.selectedIds, scopeIds, state.activeClass) : [],
    [data, state.selectedIds, scopeIds, state.activeClass])
  const stats = useMemo(() => data ? crossClassEvidence(data.index, data.samples, centers, state.k) : null,
    [data, centers, state.k])
  const sampleMap = useMemo(() => new Map(data?.samples.map(s => [s.id, s])), [data])
  const comparison = compareNeighbors(data?.index.get(state.focusId ?? '') ?? [], state.k)
  const previewId = inspectedId !== undefined ? inspectedId : preview?.center === state.focusId ? preview.id : null
  const locate = (id: string) => {
    if (!state.focusId) return
    setPreview({ center: state.focusId, id })
    actions.hover(id)
    onLocate?.(id)
  }
  function column(title: string, rows: ComparedNeighbor[]) {
    return <div className="neighbor-column"><h3>{title} <span>前 {state.k} 名</span></h3>
      <ol>{rows.map(row => <li key={row.neighbor_id}>
        <button type="button" className={`neighbor-row ${row.status} ${previewId === row.neighbor_id ? 'inspecting' : ''}`}
          aria-label={`查看近邻 ${row.neighbor_id}，${statusText[row.status]}`}
          aria-pressed={previewId === row.neighbor_id}
          title={`高维排名 ${row.rank_high}；二维排名 ${row.rank_2d}；${statusText[row.status]}`}
          onMouseEnter={() => actions.hover(row.neighbor_id)} onMouseLeave={() => actions.hover(previewId)}
          onFocus={() => actions.hover(row.neighbor_id)} onBlur={() => actions.hover(previewId)}
          onClick={() => locate(row.neighbor_id)}>
          <span className="neighbor-id">{row.neighbor_id}<small>{sampleMap.get(row.neighbor_id)?.label ?? '类别缺失'}</small></span>
          <span className="neighbor-ranks">高维 #{row.rank_high}<br />二维 #{row.rank_2d}</span>
          <span className={`neighbor-badge ${row.status}`}>{statusText[row.status]}</span>
        </button>
      </li>)}</ol>
    </div>
  }
  return <section className="neighbor-view" aria-label="近邻核验">
    <header className="neighbor-heading"><div><span className="neighbor-kicker">NEIGHBOR EVIDENCE</span><h2>看起来相近，真的相近吗？</h2></div>
      <span className="neighbor-method">{state.method === 'tsne' ? 't-SNE' : state.method.toUpperCase()} · k = {state.k}</span></header>
    <p className="neighbor-note">近邻排名始终在完整底层样本中计算。筛选只改变统计中心点；点击邻居保留当前中心。</p>
    {error ? <div role="alert" className="neighbor-empty">{error}<button onClick={() => setAttempt(a => a + 1)}>重新加载</button></div>
      : !data ? <p role="status" className="neighbor-empty">正在读取近邻与样本表…</p>
      : centers.length === 0 ? <p role="status" className="neighbor-empty">当前选区为空，请重新选择样本。</p>
      : <>
        <div className="neighbor-summary" data-testid="cross-class">
          <div><small>统计中心点</small><strong>{centers.length}</strong></div>
          <div><small>二维异类关系中，高维也在前 k</small><strong>{stats?.missingCenters ? '数据不完整' :
            stats?.ratio === null ? '不适用' : `${((stats?.ratio ?? 0) * 100).toFixed(1)}%`}</strong></div>
          <div><small>有向关系 · 分子 / 分母</small><strong>{stats?.numerator} / {stats?.denominator}</strong></div>
        </div>
        {!!stats?.missingCenters && <p role="alert">{stats.missingCenters} 个中心缺少完整排名或类别，不能据此报告选区比例。</p>}
        {stats?.denominator === 0 && !stats.missingCenters && <p className="neighbor-note">没有二维前 k 异类关系，分母为 0，不适用。</p>}
        {!state.focusId ? <p className="neighbor-empty">点击散点或输入样本 ID，查看两列近邻。</p>
          : !sampleMap.has(state.focusId) ? <p role="alert">当前数据集中没有该焦点 ID，请重新选择。</p>
          : <>
            <div className="neighbor-cards"><div><h3>固定中心 · {state.focusId}</h3><SampleCard key={`${baseUrl}/${state.focusId}`} id={state.focusId} baseUrl={baseUrl} /></div>
              <div><h3>核验邻居 · {previewId ?? '点击下方任一行'}</h3><SampleCard key={`${baseUrl}/${previewId}`} id={previewId} baseUrl={baseUrl} /></div></div>
            <div className="neighbor-legend"><span className="neighbor-badge retained">保留</span>两列共有
              <span className="neighbor-badge lost">丢失</span>仅高维前 k
              <span className="neighbor-badge introduced">新增</span>仅二维前 k
              <strong data-testid="overlap">{comparison.complete ? `保留 ${comparison.retained}/${state.k} · 邻域误差 ${(comparison.error! * 100).toFixed(1)}%` : '近邻表不完整，无法计算误差'}</strong></div>
            <div className="neighbor-columns">{column('原始高维空间', comparison.high)}{column('二维投影空间', comparison.low)}</div>
          </>}
      </>}
  </section>
}
