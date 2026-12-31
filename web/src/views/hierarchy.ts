import type { Branch, NodeXY, Sample, State } from '../contract'

export type HierarchyData = { samples: Sample[]; levels: NodeXY[]; hierarchy: Branch[] }

export function indexHierarchy({ samples, levels, hierarchy }: HierarchyData) {
  const labels = new Map(samples.map(s => [s.id, s.label]))
  const branches = new Map(hierarchy.map(b => [b.node_id, b]))
  const points = new Map(levels.map(p => [p.node_id, p]))
  const layers = new Map<number, NodeXY[]>()
  const parents = new Map<string, string[]>()
  const byId = new Map<string, string>()
  if (labels.size !== samples.length || !samples.length || points.size !== levels.length ||
      branches.size !== hierarchy.length || hierarchy.length + samples.length !== levels.length)
    throw new Error('层级表中有重复或缺失的记录')
  for (const p of levels) {
    const layer = layers.get(p.level) ?? []
    layer.push(p)
    layers.set(p.level, layer)
    if (p.level === 0) {
      if (!p.id || !labels.has(p.id) || byId.has(p.id)) throw new Error('L0 与样本表不一致')
      byId.set(p.id, p.node_id)
    } else if (branches.get(p.node_id)?.level !== p.level) throw new Error('缺少代表点映射')
  }
  if (byId.size !== samples.length) throw new Error('缺少底层坐标')
  for (const b of hierarchy) {
    const expected = new Set<string>()
    for (const child of new Set(b.child_ids)) {
      const p = points.get(child)
      if (!p || p.level !== b.level - 1) throw new Error('层间引用错误 ' + child)
      const incoming = parents.get(child) ?? []
      incoming.push(b.node_id)
      parents.set(child, incoming)
      if (p.id && p.level === 0) expected.add(p.id)
      else branches.get(child)?.member_ids.forEach(id => expected.add(id))
    }
    if (!expected.size || expected.size !== new Set(b.member_ids).size ||
        b.member_ids.some(id => !expected.has(id))) throw new Error('覆盖集合有误 ' + b.node_id)
  }
  const top = Math.max(...layers.keys())
  if (levels.some(p => p.level !== top && !parents.has(p.node_id))) throw new Error('层间缺少连边')
  const categories = [...new Set(labels.values())].sort()
  return { labels, branches, points, parents, layers, top, categories }
}

export type HierarchyIndex = ReturnType<typeof indexHierarchy>

export function composition(ids: Iterable<string>, index: HierarchyIndex) {
  const counts = new Map<string, number>()
  for (const id of new Set(ids)) {
    const label = index.labels.get(id)
    if (label !== undefined) counts.set(label, (counts.get(label) ?? 0) + 1)
  }
  return index.categories.flatMap(label => counts.has(label) ? [{label, n: counts.get(label)!}] : [])
}

// Within a path, null means the whole branch. [] must not revert to all samples.
export function selection(index: HierarchyIndex, state: State) {
  const current = index.branches.get(state.path[state.path.length-1] ?? '')
  if (state.level !== (current ? current.level - 1 : index.top) ||
      state.path.length !== index.top - state.level ||
      state.path.some((id, i) => i && !index.branches.get(state.path[i-1])?.child_ids.includes(id)))
    throw new Error('当前路径与层级不一致')
  const coverage = new Set(current ? current.member_ids : index.labels.keys())
  const brushed = state.selectedIds === null ? coverage : new Set(state.selectedIds.filter(id => coverage.has(id)))
  const active = state.activeClass === null ? brushed :
    new Set([...brushed].filter(id => index.labels.get(id) === state.activeClass))
  const children = current && new Set(current.child_ids)
  const projection = (index.layers.get(state.level) ?? []).map(p => {
    const branch = index.branches.get(p.node_id)
    const related = !children || children.has(p.node_id)
    const ids = branch ? branch.member_ids : [p.id!]
    return { point: p, branch, related, highlighted: related && ids.some(id => active.has(id)) }
  })
  return { coverage, brushed, active, projection }
}

// Optional adapter for a functional store. Retain the team's State and Actions types.
export type Navigation = { state: State; history: State[] }

export function drill(nav: Navigation, index: HierarchyIndex, node: Branch): Navigation {
  const { state, history } = nav
  const branch = index.branches.get(node.node_id)
  const parent = index.branches.get(state.path[state.path.length-1] ?? '')
  if (!branch || branch.level !== state.level || (parent && !parent.child_ids.includes(branch.node_id)))
    return nav
  const allowed = new Set(branch.member_ids)
  const selectedIds = state.selectedIds === null ? [...allowed] : state.selectedIds.filter(id => allowed.has(id))
  const viewports = { ...state.viewports }
  delete viewports.humap
  const next = {
    ...state, level: branch.level - 1, path: [...state.path, branch.node_id],
    viewports, selectedIds, hoverId: null,
    focusId: state.focusId && selectedIds.includes(state.focusId) ? state.focusId : null,
  }
  return { state: next, history: [...history, structuredClone({...state,hoverId:null})] }
}

export function back(nav: Navigation): Navigation {
  const previous = nav.history[nav.history.length-1]
  if (!previous) return nav
  const { k, method, colorMode } = nav.state
  return { state: { ...previous, k, method, colorMode }, history: nav.history.slice(0, -1) }
}

// Resolve an upper-level brush using actual edges, even when a child has several parents.
export function expandBrush(index: HierarchyIndex, nodeIds: string[]) {
  const ids = new Set<string>()
  for (const key of nodeIds) {
    const p = index.points.get(key)
    if (p?.level === 0) ids.add(p.id!)
    else index.branches.get(key)?.member_ids.forEach(i => ids.add(i))
  }
  return [...ids]
}

const colors = ['#077c74', '#cf571c', '#6b52be', '#2582c0', '#bf416d',
                '#778929', '#a56a20', '#0089a0', '#49518f', '#ad4761']
export function classColor(index: HierarchyIndex, label: string) {
  return colors[index.categories.indexOf(label) % colors.length]
}

/** Compare whole branches, independent of the current brush and class filter. */
export function compareBranch(index:HierarchyIndex, nodeId:string, representatives:Record<string,string>) {
  const parent=index.branches.get(nodeId)
  if (!parent || parent.level<2) return null
  function row(branch:Branch) {
    const ids=new Set(branch.member_ids)
    const representative=representatives[branch.node_id]
    return {
      branch, total:ids.size, representative,
      label:ids.has(representative) ? index.labels.get(representative) : undefined,
      parts:composition(ids,index).map(part=>({...part, fraction:part.n/ids.size}))
    }
  }
  const whole=row(parent)
  const children=[...new Set(parent.child_ids)].map(id=>row(index.branches.get(id)!))
  const shared=new Set<string>(), seen=new Set<string>()
  for (const child of children) for (const id of new Set(child.branch.member_ids)) {
    if (seen.has(id)) shared.add(id)
    seen.add(id)
  }
  const labels=new Set(children.map(c=>c.label))
  const missing=labels.has(undefined) ? null : whole.parts.filter(p=>!labels.has(p.label))
  return {whole, children, shared:shared.size, missing}
}
