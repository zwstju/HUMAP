// Placeholder slots for the four teammate components.
// Each slot already reads/writes the shared state, so the skeleton is demoable
// before teammates merge their own views. Round 2 swaps these for:
//   HierarchyView.tsx (胡沛亮), QualityView.tsx (赵文帅),
//   NeighborView.tsx (杜元杰), SampleCard.tsx (杨皓博).
import { useStore } from '../store/StoreProvider'
import { LABEL_CN, LABELS, METHOD_NAMES, PALETTE } from '../store/data'

export function HierarchySlot() {
  const { data, state, actions, derived } = useStore()
  if (!data) return null
  const byId = (id: string) => data.hierarchy.find((b) => b.node_id === id)
  const topNodes = data.hierarchy.filter((b) => b.level === 2)
  const path0 = state.path[0]
  const children = path0 ? (byId(path0)?.child_ids.map(byId).filter(Boolean) ?? []) : []
  const cover = state.path.length ? derived.coverageIds.length : derived.allIds.length

  return (
    <div className="panel">
      <div className="panel-title">
        层级导航 <span className="owner">胡沛亮 · 待接入</span>
      </div>
      <div className="path">全部{state.path.length ? ' / ' + state.path.join(' / ') : ''}</div>
      <div className="tree">
        {topNodes.map((b) => (
          <button
            key={b.node_id}
            className={`node ${state.path.includes(b.node_id) ? 'on' : ''}`}
            onClick={() => actions.drill(b)}
          >
            {b.node_id} · {b.member_ids.length} 个样本
          </button>
        ))}
        {children.map((b) => b && (
          <button
            key={b.node_id}
            className={`node child ${state.path.includes(b.node_id) ? 'on' : ''}`}
            onClick={() => actions.drill(b)}
          >
            ↳ {b.node_id} · {b.member_ids.length} 个样本
          </button>
        ))}
        <button className="node" disabled={!state.path.length} onClick={() => actions.back()}>
          ← 返回上层
        </button>
      </div>
      <div className="coverage">当前覆盖 {cover} / {derived.allIds.length} 个底层 ID</div>
      <hr />
      <div className="panel-title">
        样本卡 <span className="owner">杨皓博 · 待接入</span>
      </div>
      {state.focusId ? (
        <div className="sample">
          <strong>{state.focusId}</strong>　{LABEL_CN[derived.labelOf(state.focusId)] ?? derived.labelOf(state.focusId)}
          <div className="muted">模拟样本无原图</div>
        </div>
      ) : (
        <div className="muted">选区为空</div>
      )}
      <button className="mini" onClick={() => {
        actions.reset()
        actions.focus('M007')
      }}>查看 M007</button>
    </div>
  )
}

export function QualitySlot() {
  const { state, actions, derived } = useStore()
  const base = derived.baseIds
  const mean = (label: string, method: 'humap' | 'umap' | 'tsne') => {
    const ids = base.filter((id) => derived.labelOf(id) === label)
    if (!ids.length) return null
    return ids.reduce((s, id) => s + derived.errorOf(id, method, state.k), 0) / ids.length
  }
  return (
    <div className="panel">
      <div className="panel-title">
        各类平均近邻误差 <span className="owner">赵文帅 · 待接入</span>
      </div>
      <p className="muted">点类别行筛选，再点取消；三列共用 0–100% 刻度，越短越好。</p>
      <div className="qrow qhead">
        <span>类别 / 数量</span>
        {METHOD_NAMES.map((n) => <span key={n}>{n}</span>)}
      </div>
      {LABELS.map((l, i) => {
        const n = base.filter((id) => derived.labelOf(id) === l).length
        const on = state.activeClass === l
        return (
          <button
            key={l}
            className={`qrow ${on ? 'on' : ''}`}
            onClick={() => actions.filterClass(l)}
          >
            <span><i style={{ background: PALETTE[i] }} /> {LABEL_CN[l]} · {n}</span>
            {(['humap', 'umap', 'tsne'] as const).map((m) => {
              const v = mean(l, m)
              return (
                <span key={m}>
                  {v === null ? '—' : `${Math.round(v * 100)}%`}
                  {v !== null && <i className="bar" style={{ width: `${Math.round(v * 100)}%` }} />}
                </span>
              )
            })}
          </button>
        )
      })}
    </div>
  )
}

export function NeighborSlot() {
  const { data, state, actions, derived } = useStore()
  if (!data) return null
  const f = state.focusId
  if (!f) return (
    <div className="panel">
      <div className="panel-title">邻居核验 <span className="owner">杜元杰 · 待接入</span></div>
      <p className="muted">选区为空，请清除筛选后重新选择焦点样本。</p>
    </div>
  )
  const rows = data.neighbors[state.method].filter((x) => x.id === f)
  const q = derived.qualityByK[state.method]?.[state.k]?.[f]
  return (
    <div className="panel">
      <div className="panel-title">
        邻居核验 <span className="owner">杜元杰 · 待接入</span>
      </div>
      <p className="muted">
        {f} · {METHOD_NAMES[['humap', 'umap', 'tsne'].indexOf(state.method)]}　保留 {q?.overlap_count ?? 0}/{state.k}　
        <strong>{Math.round((q?.error ?? 0) * 100)}%</strong> 误差
      </p>
      <div className="two">
        {(['rank_high', 'rank_2d'] as const).map((key, i) => (
          <div key={key}>
            <div className="sub">{i ? '二维投影' : '高维输入'}</div>
            {rows.filter((x) => x[key] <= state.k).sort((a, b) => a[key] - b[key]).map((x) => (
              <div
                key={x.neighbor_id}
                className="n"
                title={`高维第 ${x.rank_high} 名，二维第 ${x.rank_2d} 名`}
                onClick={() => actions.focus(x.neighbor_id)}
              >
                <span className="tag">
                  {Math.max(x.rank_high, x.rank_2d) <= state.k ? '保留' : i ? '新增' : '丢失'}
                </span>
                {x[key]}　{x.neighbor_id}　{LABEL_CN[derived.labelOf(x.neighbor_id)] ?? ''}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="muted">悬停看双排名，点击邻居切换焦点（保留中心点由杜元杰组件实现）。</p>
    </div>
  )
}
