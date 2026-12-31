import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compareNeighbors, crossClassEvidence, indexNeighbors, selectCenters } from './neighbors.ts'
import type { Method, Sample } from '../contract.ts'

const fixture = (method: Method) => indexNeighbors(JSON.parse(readFileSync(new URL(`../../public/fixture/neighbors-${method}.json`, import.meta.url), 'utf8')), method)
test('M007 known answer, dual ranks, and method change', () => {
  const comparison = compareNeighbors(fixture('humap').get('M007')!, 5)
  assert.equal(comparison.complete, true)
  assert.equal(comparison.error, 0.6)
  assert.deepEqual(comparison.high.filter(r => r.status === 'retained').map(r => r.neighbor_id).sort(), ['M025', 'M029'])
  const m034 = comparison.low.find(r => r.neighbor_id === 'M034')!
  assert.equal(m034.rank_2d, 4); assert.equal(m034.rank_high, 24)
  assert.equal(m034.status, 'introduced')
  assert.equal(compareNeighbors(fixture('tsne').get('M007')!, 5).error, 0.8)
})
test('all fixture rows agree with the independently supplied quality tables for all k', () => {
  for (const method of ['humap', 'umap', 'tsne'] as Method[]) {
    const index = fixture(method)
    const quality = JSON.parse(readFileSync(new URL(`../../public/fixture/quality-${method}.json`, import.meta.url), 'utf8'))
    for (const row of quality) {
      const result = compareNeighbors(index.get(row.id)!, row.k)
      assert.equal(result.complete, true)
      assert.equal(result.retained, row.overlap_count)
      assert.ok(Math.abs(result.error! - row.error) < 1e-12)
    }
  }
})
const samples = [
  { id: 'a', label: 'A', row: 0, source_id: 'a' },
  { id: 'b', label: 'B', row: 1, source_id: 'b' },
  { id: 'c', label: 'A', row: 2, source_id: 'c' },
] satisfies Sample[]
test('null vs empty, hierarchy intersection and class-filtered centers', () => {
  assert.deepEqual(selectCenters(samples, null, null, null), ['a', 'b', 'c'])
  assert.deepEqual(selectCenters(samples, [], null, null), [])
  assert.deepEqual(selectCenters(samples, ['a', 'b'], ['a', 'c'], null), ['a'])
  assert.deepEqual(selectCenters(samples, null, null, 'B'), ['b'])
})
test('directed denominator includes candidates outside the selected class and counts reciprocals', () => {
  const index = indexNeighbors([
    { id: 'a', neighbor_id: 'b', method: 'umap', rank_high: 1, rank_2d: 1 },
    { id: 'b', neighbor_id: 'a', method: 'umap', rank_high: 2, rank_2d: 1 },
    { id: 'b', neighbor_id: 'c', method: 'umap', rank_high: 1, rank_2d: 2 },
    { id: 'c', neighbor_id: 'a', method: 'umap', rank_high: 1, rank_2d: 1 },
  ], 'umap')
  assert.deepEqual(crossClassEvidence(index, samples, ['a', 'b', 'a'], 1), { numerator: 1, denominator: 2, ratio: .5, missingCenters: 0 })
  assert.equal(crossClassEvidence(index, samples, ['a'], 1).denominator, 1)
  assert.equal(crossClassEvidence(index, samples, ['c'], 1).ratio, null)
  assert.equal(crossClassEvidence(index, samples, [], 1).ratio, null)
  assert.equal(crossClassEvidence(index, samples, ['missing'], 1).missingCenters, 1)
})
test('rejects corrupt tables and reports missing ranks instead of falsely low error', () => {
  const row = { id: 'a', neighbor_id: 'b', method: 'humap', rank_high: 1, rank_2d: 1 }
  assert.throws(() => indexNeighbors([row, row], 'humap'), /重复/)
  assert.throws(() => indexNeighbors([row], 'tsne'), /字段/)
  assert.throws(() => indexNeighbors([{ ...row, rank_high: 0 }], 'humap'))
  assert.equal(compareNeighbors(indexNeighbors([row], 'humap').get('a')!, 5).error, null)
  assert.equal(indexNeighbors([{ ...row, neighbor_id: 'a' }], 'humap').size, 0)
})
