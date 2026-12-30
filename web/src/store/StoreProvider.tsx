// Shared state & actions implementing web/src/contract.ts.
// Any component can call useStore() to read state / actions / derived data.
import React, { createContext, useContext, useMemo, useState } from 'react'
import type { Actions, Branch, Method, Point, Quality, State } from '../contract'
import { loadFixture, type FixtureData } from './data'

export const initialState: State = {
  mode: 'fixture',
  viewports: {},
  dataset: 'fashion',
  run: 'r1',
  method: 'humap',
  k: 5,
  level: 0,
  path: [],
  selectedIds: null,
  focusId: 'M007',
  activeClass: null,
  hoverId: null,
  colorMode: 'label',
}

// Extra helpers used by the toolbar / state replay, on top of the contract.
export type ExtraActions = {
  changeMode: (mode: State['mode']) => void
  changeDataset: (dataset: string) => void
  changeColorMode: (colorMode: State['colorMode']) => void
  setViewport: (method: Method, vp: { x: number; y: number; scale: number }) => void
  clearSelection: () => void
  importState: (state: State) => void
}

export type StoreActions = Actions & ExtraActions

export type Derived = {
  allIds: string[]
  coverageIds: string[]
  baseIds: string[]
  activeIds: string[]
  points: Record<Method, Point[]>
  qualityByK: Record<Method, Record<number, Record<string, Quality>>>
  labelOf: (id: string) => string
  errorOf: (id: string, method: Method, k: State['k']) => number
}

export type StoreValue = {
  data: FixtureData | null
  loading: boolean
  error: string | null
  state: State
  actions: StoreActions
  derived: Derived
}

const StoreContext = createContext<StoreValue | null>(null)

const intersect = (a: string[], b: string[] | null) =>
  b === null ? a : a.filter((id) => b.includes(id))

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<FixtureData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [state, setState] = useState<State>(initialState)

  React.useEffect(() => {
    let alive = true
    loadFixture()
      .then((d) => {
        if (!alive) return
        setData(d)
        setLoading(false)
      })
      .catch((e: Error) => {
        if (!alive) return
        setError(e.message)
        setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [])

  const actions = useMemo<StoreActions>(() => {
    const clearSel = (s: State): State => ({ ...s, selectedIds: null, activeClass: null })
    const levelOfPath = (path: string[], d: FixtureData | null): number => {
      if (!path.length || !d) return 0
      const node = d.hierarchy.find((b) => b.node_id === path[path.length - 1])
      return node ? node.level : 0
    }
    return {
      brush: (ids) => setState((s) => ({ ...s, selectedIds: ids })),
      focus: (id) => setState((s) => ({ ...s, focusId: id })),
      hover: (id) => setState((s) => ({ ...s, hoverId: id })),
      filterClass: (label) =>
        setState((s) => ({ ...s, activeClass: s.activeClass === label ? null : label })),
      drill: (node: Branch) =>
        setState((s) => {
          const path = node.node_id.startsWith('A')
            ? [node.node_id]
            : [s.path[0], node.node_id].filter(Boolean) as string[]
          return { ...clearSel(s), path, level: node.level }
        }),
      back: () =>
        setState((s) => {
          const path = s.path.slice(0, -1)
          return {
            ...clearSel(s),
            path,
            level: levelOfPath(path, data),
          }
        }),
      reset: () => setState(initialState),
      changeK: (k) => setState((s) => ({ ...s, k })),
      changeMethod: (method) => setState((s) => ({ ...s, method })),
      changeMode: (mode) =>
        setState((s) => ({ ...s, mode, selectedIds: null, activeClass: null, path: [], level: 0, focusId: 'M007' })),
      changeDataset: (dataset) =>
        setState((s) => ({ ...s, dataset, selectedIds: null, activeClass: null, path: [], level: 0, focusId: 'M007' })),
      changeColorMode: (colorMode) => setState((s) => ({ ...s, colorMode })),
      setViewport: (method, vp) =>
        setState((s) => ({ ...s, viewports: { ...s.viewports, [method]: vp } })),
      clearSelection: () => setState((s) => clearSel(s)),
      importState: (next) => setState({ ...initialState, ...next }),
    }
  }, [data])

  const derived = useMemo<Derived>(() => {
    const empty: Derived = {
      allIds: [],
      coverageIds: [],
      baseIds: [],
      activeIds: [],
      points: { humap: [], umap: [], tsne: [] },
      qualityByK: { humap: {}, umap: {}, tsne: {} },
      labelOf: () => '',
      errorOf: () => 0,
    }
    if (!data) return empty

    const allIds = data.samples.map((x) => x.id)
    const byId = new Map(data.samples.map((x) => [x.id, x]))
    const labelOf = (id: string) => byId.get(id)?.label ?? ''
    const last = state.path[state.path.length - 1]
    const node = last ? data.hierarchy.find((b) => b.node_id === last) : undefined
    const coverageIds = node ? node.member_ids : allIds
    const baseIds = intersect(coverageIds, state.selectedIds)
    const activeIds = state.activeClass
      ? baseIds.filter((id) => labelOf(id) === state.activeClass)
      : baseIds

    const qualityByK = {} as Derived['qualityByK']
    for (const m of ['humap', 'umap', 'tsne'] as Method[]) {
      const byK: Record<number, Record<string, Quality>> = {}
      for (const row of data.quality[m]) {
        ;(byK[row.k] ??= {})[row.id] = row
      }
      qualityByK[m] = byK
    }

    const points: Record<Method, Point[]> = {
      humap: data.levels.filter((p) => p.level === 0).map((p) => ({ id: p.id!, x: p.x, y: p.y })),
      umap: data.umap,
      tsne: data.tsne,
    }

    const errorOf = (id: string, method: Method, k: State['k']) =>
      qualityByK[method]?.[k]?.[id]?.error ?? 0

    return { allIds, coverageIds, baseIds, activeIds, points, qualityByK, labelOf, errorOf }
  }, [data, state.path, state.selectedIds, state.activeClass])

  const value = useMemo<StoreValue>(
    () => ({ data, loading, error, state, actions, derived }),
    [data, loading, error, state, actions, derived],
  )

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore 必须在 StoreProvider 内使用')
  return ctx
}
