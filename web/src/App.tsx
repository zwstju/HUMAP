import React, { useRef } from 'react'
import type { State } from './contract'
import { useStore } from './store/StoreProvider'
import { LABEL_CN, LABELS, METHOD_NAMES, PALETTE } from './store/data'
import { ScatterPlot } from './views/ScatterPlot'
import { HierarchySlot, NeighborSlot, QualitySlot } from './views/Slots'

export default function App() {
  const { data, loading, error, state, actions, derived } = useStore()
  const fileRef = useRef<HTMLInputElement>(null)

  const exportState = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'state.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const importState = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    file.text().then((t) => {
      try {
        actions.importState(JSON.parse(t) as State)
      } catch {
        alert('state.json 格式无效')
      }
    })
    e.target.value = ''
  }

  if (loading) return <div className="loading">正在加载 fixture 数据…</div>
  if (error) return <div className="loading error">加载失败：{error}</div>

  const synthetic = data?.manifest.synthetic

  return (
    <div className="app">
      <header>
        <div>
          <div className="eyebrow">HUMAP / EXPLORER</div>
          <h1>投影图上的邻居，真的相似吗？</h1>
        </div>
        <div className="toolbar">
          <label className="sel">
            数据
            <select value={state.mode} onChange={(e) => actions.changeMode(e.target.value as State['mode'])}>
              <option value="fixture">模拟联调 / fixture</option>
              <option value="pilot">pilot</option>
              <option value="main">main</option>
            </select>
          </label>
          <span className="group">
            评价 k
            {([5, 15, 30] as const).map((k) => (
              <button key={k} className={`chip ${state.k === k ? 'on' : ''}`} onClick={() => actions.changeK(k)}>
                {k}
              </button>
            ))}
          </span>
          <button
            className={`chip ${state.colorMode === 'error' ? 'on' : ''}`}
            onClick={() => actions.changeColorMode(state.colorMode === 'error' ? 'label' : 'error')}
          >
            {state.colorMode === 'error' ? '切回类别' : '按误差着色'}
          </button>
          <button className="chip" onClick={() => actions.reset()}>重置</button>
          <button className="mini" onClick={exportState}>导出 state.json</button>
          <button className="mini" onClick={() => fileRef.current?.click()}>导入</button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={importState} />
        </div>
      </header>

      {synthetic && (
        <div className="notice">
          模拟联调 · {data?.manifest.n} 个模拟样本，坐标与分支均为人工生成，禁止用作实验结果。
          试着点 A0 → B0 → 查看 M007 → 切换 t-SNE → 改变 k。
        </div>
      )}

      <main className="layout">
        <HierarchySlot />
        <section className="stage">
          <div className="legend">
            <div className="legend-row">
              <b>底层投影对照</b><span className="owner">冯世杰 · ui-core</span>
              <span className="count">{derived.activeIds.length} / {derived.allIds.length} 个样本</span>
              <button className="mini" onClick={() => actions.clearSelection()}>清除框选与类别</button>
            </div>
            <div className="hint">
              拖动框选，三图高亮同一批 ID；点击点查看近邻；黑圈表示焦点。
              {state.colorMode === 'error' ? (
                <span className="scale">误差 0% <i className="ramp" /> 100%</span>
              ) : (
                <span className="cat">
                  {LABELS.map((l, i) => (
                    <span key={l} style={{ color: PALETTE[i] }}>● {LABEL_CN[l]}</span>
                  ))}
                </span>
              )}
            </div>
          </div>
          <div className="charts">
            {(['humap', 'umap', 'tsne'] as const).map((m, i) => (
              <ScatterPlot key={m} method={m} index={i} />
            ))}
          </div>
          <div className="method-line">
            当前评价方法：<b>{METHOD_NAMES[['humap', 'umap', 'tsne'].indexOf(state.method)]}</b>
            {state.activeClass && <>　类别筛选：<b>{LABEL_CN[state.activeClass] ?? state.activeClass}</b></>}
            {state.selectedIds !== null && <>　框选：{state.selectedIds.length} 个 ID</>}
            {state.path.length > 0 && <>　层级路径：{state.path.join(' / ')}</>}
          </div>
        </section>
      </main>

      <div className="bottom">
        <QualitySlot />
        <NeighborSlot />
      </div>

      <footer>
        误差 = 1 − 两边共同的近邻个数 / k。近邻始终在全部底层样本中计算，筛选只改变汇总范围。
      </footer>
    </div>
  )
}
