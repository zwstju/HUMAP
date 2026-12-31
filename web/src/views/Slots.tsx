import { useStore } from '../store/StoreProvider'
import { LABEL_CN, METHOD_NAMES } from '../store/data'
import { classColor } from './hierarchy'

export function QualitySlot() {
  const { state, actions, derived, data } = useStore()
  const base = derived.baseIds
  const mean = (label: string, method: 'humap' | 'umap' | 'tsne') => {
    const ids = base.filter((id) => derived.labelOf(id) === label)
    if (!ids.length) return null
    return ids.reduce((s, id) => s + derived.errorOf(id, method, state.k), 0) / ids.length
  }
  return (
    <div className="panel">
      <div className="panel-title">
        各类平均近邻误差 <span className="owner">ui-core 联调</span>
      </div>
      <p className="muted">点类别行筛选，再点取消；三列共用 0–100% 刻度，越短越好。</p>
      <div className="qrow qhead">
        <span>类别 / 数量</span>
        {METHOD_NAMES.map((n) => <span key={n}>{n}</span>)}
      </div>
      {data?.index.categories.map((l) => {
        const n = base.filter((id) => derived.labelOf(id) === l).length
        const on = state.activeClass === l
        return (
          <button
            key={l}
            className={`qrow ${on ? 'on' : ''}`}
            onClick={() => actions.filterClass(l)}
          >
            <span><i style={{ background: classColor(data.index,l) }} /> {LABEL_CN[l]??l} · {n}</span>
            {(['humap', 'umap', 'tsne'] as const).map((m) => {
              const v = mean(l, m)
              return (
                <span key={m}>
                  {v === null ? '—' : `${Math.round(v * 100)}%`}
                  {v !== null && <i className="bar" style={{ flex: '0 1 auto', width: `${Math.round(v * 100)}%` }} />}
                </span>
              )
            })}
          </button>
        )
      })}
    </div>
  )
}
