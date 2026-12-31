import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Actions, State } from '../contract'
import { classColor, composition, selection } from './hierarchy'
import type { HierarchyIndex } from './hierarchy'
import './HierarchyView.css'

export type HierarchyProps = {
  index: HierarchyIndex
  state: State
  actions: Pick<Actions, 'drill' | 'back' | 'focus' | 'brush'>
}

function Directory({ index, state, actions }: HierarchyProps) {
  // Key expansion by the entire route so two incoming edges remain independent.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const tree = useRef<HTMLUListElement>(null)
  const { coverage, active, projection } = selection(index, state)
  const highlighted = projection.filter(p => p.highlighted && p.branch)
  const preview = highlighted.length === 1 ? highlighted[0].branch?.node_id : undefined
  const pathKey = JSON.stringify(state.path)
  useLayoutEffect(() => {
    const path: string[] = JSON.parse(pathKey)
    if (path.length) setExpanded(previous => {
      const next = new Set(previous)
      path.forEach((_, i) => next.add(JSON.stringify(path.slice(0, i+1))))
      return next
    })
  }, [pathKey])
  useLayoutEffect(() => {
    const list = tree.current
    const row = list?.querySelector<HTMLElement>('[data-current=true]') ??
      list?.querySelector<HTMLElement>('[data-preview=true]')
    if (!list || !row) return
    const delta = row.getBoundingClientRect().top - list.getBoundingClientRect().top
    if (delta < 0 || delta + row.offsetHeight > list.clientHeight)
      list.scrollTop += delta - 6
  }, [pathKey, preview, expanded])
  const counts = composition(coverage, index)
  function navigate(route: string[]) {
    let common = 0
    while (common < route.length && route[common] === state.path[common]) common++
    for (let i = state.path.length; i > common; --i) actions.back()
    for (const id of route.slice(common)) actions.drill(index.branches.get(id)!)
  }
  function renderNode(key: string, ancestors: string[]): ReactNode {
    const node = index.branches.get(key)
    if (!node) {
      const id = index.points.get(key)!.id!
      return <li key={key}>
        <button className="hv-leaf" aria-pressed={state.focusId === id} onClick={() => {
          navigate(ancestors)
          actions.brush([id])
          actions.focus(id)
        }}><i style={{ background: classColor(index, index.labels.get(id)!) }} />{id}</button>
      </li>
    }
    const route = [...ancestors, key]
    const token = JSON.stringify(route)
    const onPath = route.every((id, i) => id === state.path[i])
    const here = onPath && route.length === state.path.length
    const open = expanded.has(token)
    const parts = composition(node.member_ids, index)
    const total = new Set(node.member_ids).size
    const summary = parts.map(({label, n}) => label + ' ' + n).join('，')
    return <li key={key}>
      <div className="hv-row" data-current={here} data-path={onPath} data-preview={preview === key}>
        <button className="hv-expand" aria-expanded={open}
          aria-label={(open ? '折叠 ' : '展开 ') + key}
          onClick={() => {
            const next = new Set(expanded)
            if (open) next.delete(token)
            else next.add(token)
            setExpanded(next)
          }}>
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M6 3l5 5-5 5" stroke="currentColor" strokeWidth="2" />
          </svg>
        </button>
        <button className="hv-drill" title={summary} aria-current={here ? 'step' : undefined}
          aria-label={(here ? '当前 ' : onPath ? '回到 ' : '下钻 ') + key + '，覆盖 ' + total + '，' + summary}
          onClick={() => navigate(route)}>
          <b>{key}</b><span>{total} 个</span>
          <small>{here ? '当前' : onPath ? '回到' : '下钻'}</small>
          <span className="hv-stack" aria-hidden="true">
            {parts.map(({label, n}) => <i key={label} title={label + ' ' + n}
              style={{ width: (100*n/total) + '%', background: classColor(index, label) }} />)}
          </span>
        </button>
      </div>
      {open && <ul>{node.child_ids.map(c => renderNode(c, route))}</ul>}
    </li>
  }

  return <aside className="hv" aria-label="HUMAP 层级导航">
    <header><strong>层级导航</strong>
      <button disabled={!state.path.length} onClick={() => actions.back()}>‹ 返回</button>
    </header>
    <nav aria-label="层级路径">
      <button onClick={() => navigate([])}>全部</button>
      {state.path.map((id, i) => <span key={id}> / <button onClick={() => navigate(state.path.slice(0,i+1))}>{id}</button></span>)}
    </nav>
    <div className="hv-count" aria-live="polite">
      <span>覆盖 <b data-testid="coverage">{coverage.size}</b></span>
      <span>高亮 <b data-testid="active">{active.size}</b></span>
      <span>L{state.level}</span>
    </div>
    <div className="hv-parts" aria-label="覆盖样本的类别组成">
      {counts.map(({label, n}) => <div key={label}>
        <i style={{background: classColor(index, label)}} />{label}
        <b>{n}</b><span>{(100*n/coverage.size).toFixed(1)}%</span>
      </div>)}
    </div>
    <p>箭头展开目录，点击编号下钻</p>
    <ul className="hv-tree" ref={tree}>{index.layers.get(index.top)!.map(p => renderNode(p.node_id, []))}</ul>
  </aside>
}

export function HierarchyView(props: HierarchyProps) {
  const { mode, dataset, run } = props.state
  return <Directory key={JSON.stringify([mode, dataset, run])} {...props} />
}

export default HierarchyView
