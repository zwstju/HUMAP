import type { Method, Neighbor, Sample } from '../contract.ts'

export type NeighborStatus = 'retained' | 'lost' | 'introduced'
export type ComparedNeighbor = Neighbor & { status: NeighborStatus }
export type NeighborIndex = Map<string, Neighbor[]>

/** Validate at the boundary; never silently turn a broken/missing table into zero error. */
export function indexNeighbors(value: unknown, method: Method): NeighborIndex {
  if (!Array.isArray(value)) throw new Error('近邻文件必须是 JSON 数组')
  const index: NeighborIndex = new Map()
  const seen = new Set<string>()
  for (const row of value) {
    if (!row || typeof row.id !== 'string' || typeof row.neighbor_id !== 'string' ||
        row.method !== method || !Number.isInteger(row.rank_high) || row.rank_high < 1 ||
        !Number.isInteger(row.rank_2d) || row.rank_2d < 1) throw new Error('近邻表字段或方法不符合 contract.ts')
    if (row.id === row.neighbor_id) continue
    const key = JSON.stringify([row.id, row.neighbor_id])
    if (seen.has(key)) throw new Error(`近邻关系重复：${row.id} → ${row.neighbor_id}`)
    seen.add(key)
    const group = index.get(row.id) ?? []
    group.push(row as Neighbor)
    index.set(row.id, group)
  }
  return index
}

export function compareNeighbors(rows: Neighbor[], k: number) {
  if (!Number.isInteger(k) || k < 1) throw new Error('k 必须为正整数')
  const candidates = rows.filter(row => row.id !== row.neighbor_id)
  const high = candidates.filter(row => row.rank_high <= k).sort((a, b) => a.rank_high - b.rank_high)
  const low = candidates.filter(row => row.rank_2d <= k).sort((a, b) => a.rank_2d - b.rank_2d)
  const highIds = new Set(high.map(row => row.neighbor_id))
  const lowIds = new Set(low.map(row => row.neighbor_id))
  const retained = high.filter(row => lowIds.has(row.neighbor_id)).length
  // Exact ranks 1..k must all exist, including when the on-disk union is truncated.
  const complete = [high, low].every((list, axis) => list.length === k &&
    list.every((row, i) => row[axis === 0 ? 'rank_high' : 'rank_2d'] === i + 1))
  return {
    high: high.map(row => ({ ...row, status: lowIds.has(row.neighbor_id) ? 'retained' : 'lost' } as ComparedNeighbor)),
    low: low.map(row => ({ ...row, status: highIds.has(row.neighbor_id) ? 'retained' : 'introduced' } as ComparedNeighbor)),
    retained, complete, error: complete ? 1 - retained / k : null,
  }
}

/** Scope changes centers only; candidate neighbors always come from the full dataset. */
export function selectCenters(samples: Sample[], selectedIds: string[] | null,
  scopeIds: string[] | null, activeClass: string | null): string[] {
  const selected = selectedIds === null ? null : new Set(selectedIds)
  const scope = scopeIds === null ? null : new Set(scopeIds)
  return samples.filter(s => (!selected || selected.has(s.id)) && (!scope || scope.has(s.id)) &&
    (activeClass === null || s.label === activeClass)).map(s => s.id)
}

/** Directed (center, neighbor) relations: do not deduplicate reciprocal pairs. */
export function crossClassEvidence(index: NeighborIndex, samples: Sample[], centers: string[], k: number) {
  const labels = new Map(samples.map(s => [s.id, s.label]))
  let numerator = 0, denominator = 0, missingCenters = 0
  for (const id of new Set(centers)) {
    const rows = index.get(id)
    if (!labels.has(id) || !rows) { missingCenters++; continue }
    const comparison = compareNeighbors(rows, k)
    if (!comparison.complete || comparison.low.some(row => !labels.has(row.neighbor_id))) {
      missingCenters++; continue
    }
    for (const row of comparison.low) {
      if (labels.get(id) !== labels.get(row.neighbor_id)) {
        denominator++
        if (row.rank_high <= k) numerator++
      }
    }
  }
  return { numerator, denominator, missingCenters,
    ratio: missingCenters || denominator === 0 ? null : numerator / denominator }
}
