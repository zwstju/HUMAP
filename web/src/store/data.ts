// Fixture data loader. All views read from the same in-memory dataset by ID.
import type { Branch, Neighbor, NodeXY, Point, Quality, Sample } from '../contract'

export type FixtureData = {
  samples: Sample[]
  levels: NodeXY[]
  hierarchy: Branch[]
  umap: Point[]
  tsne: Point[]
  quality: Record<'humap' | 'umap' | 'tsne', Quality[]>
  neighbors: Record<'humap' | 'umap' | 'tsne', Neighbor[]>
  manifest: { synthetic: boolean; notice: string; dims: number; n: number }
}

const base = import.meta.env.BASE_URL

async function getJson<T>(name: string): Promise<T> {
  const res = await fetch(`${base}fixture/${name}`)
  if (!res.ok) throw new Error(`无法加载 fixture/${name}: ${res.status}`)
  return (await res.json()) as T
}

export async function loadFixture(): Promise<FixtureData> {
  const [samples, levels, hierarchy, umap, tsne, qh, qu, qt, nh, nu, nt, manifest] =
    await Promise.all([
      getJson<Sample[]>('samples.json'),
      getJson<NodeXY[]>('levels.json'),
      getJson<Branch[]>('hierarchy.json'),
      getJson<Point[]>('umap.json'),
      getJson<Point[]>('tsne.json'),
      getJson<Quality[]>('quality-humap.json'),
      getJson<Quality[]>('quality-umap.json'),
      getJson<Quality[]>('quality-tsne.json'),
      getJson<Neighbor[]>('neighbors-humap.json'),
      getJson<Neighbor[]>('neighbors-umap.json'),
      getJson<Neighbor[]>('neighbors-tsne.json'),
      getJson<FixtureData['manifest']>('manifest.json'),
    ])
  return {
    samples,
    levels,
    hierarchy,
    umap,
    tsne,
    quality: { humap: qh, umap: qu, tsne: qt },
    neighbors: { humap: nh, umap: nu, tsne: nt },
    manifest,
  }
}

export const LABELS = ['Shirt', 'T-shirt/top', 'Sneaker'] as const
export const LABEL_CN: Record<string, string> = {
  Shirt: '衬衫',
  'T-shirt/top': 'T 恤',
  Sneaker: '运动鞋',
}
export const PALETTE = ['#087e75', '#c66b32', '#6972bb']
export const METHOD_NAMES = ['HUMAP', 'UMAP', 't-SNE'] as const
export const METHODS = ['humap', 'umap', 'tsne'] as const
export const labelIndex = (label: string) => LABELS.indexOf(label as (typeof LABELS)[number])
