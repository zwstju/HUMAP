import type { Method, NodeXY, Point, Quality, Sample, State, Branch } from '../contract'
import { indexHierarchy, type HierarchyIndex } from '../views/hierarchy'
import { resource, registerImages } from './assets'

export const METHOD_NAMES = ['HUMAP', 'UMAP', 't-SNE'] as const
export const METHODS = ['humap', 'umap', 'tsne'] as const
export const LABEL_CN: Record<string,string> = {
  Shirt:'衬衫', 'T-shirt/top':'T 恤', Sneaker:'运动鞋', 'Ankle boot':'短靴',
  Sandal:'凉鞋', Trouser:'长裤', Pullover:'套头衫', Dress:'连衣裙', Coat:'外套', Bag:'包',
}

export type Batch = Pick<State,'mode'|'dataset'|'run'>
export const fixture: Batch = {mode:'fixture',dataset:'fixture',run:'r1'}
export const batchKey = (b:Batch) => b.mode==='fixture'?'fixture':[b.mode,b.dataset,b.run].join('/')
export function batchTitle(b:Batch) {
  const label: Record<string,string> = {fashion:'Fashion-MNIST',mnist:'MNIST',pbmc:'PBMC 3k'}
  return b.mode==='fixture'?'模拟联调':(label[b.dataset] ?? b.dataset)+' / '+b.mode+' / '+b.run
}
export function baseUrl(b:Batch) {
  return import.meta.env.BASE_URL + (b.mode==='fixture'?'fixture':'real/'+batchKey(b))
}
export type FixtureData = {
  representatives:Record<string,string>; samples:Sample[]; levels:NodeXY[]; hierarchy:Branch[]; index:HierarchyIndex
  umap:Point[]; tsne:Point[]
  quality:Record<Method,Quality[]>
  manifest:{synthetic?:boolean;dataset?:string;n:number;dims:number;baseline_source?:string;input_sha256?:string;thumbnails?:string;representatives?:string}
}

export async function catalog():Promise<Batch[]> {
  const res=await resource(import.meta.env.BASE_URL+'real/humap-batches.json')
  if(!res.ok || !res.headers.get('content-type')?.includes('json'))return [fixture]
  const batches:Batch[]=await res.json()
  return [fixture,...batches.filter(b=>/^(pilot|main)\/(fashion|mnist|pbmc)\/[\w-]+$/.test(batchKey(b)))]
}

export async function loadData(b:Batch,signal:AbortSignal):Promise<FixtureData>{
  async function read<T>(file:string):Promise<T>{
    const url=baseUrl(b)+'/'+file+'.json'
    const response=await resource(url,{signal})
    if(!response.ok)throw Error('读取失败 '+url+' ('+response.status+')')
    return response.json()
  }
  // NeighborView loads only the active method, including outside the current branch.
  const [samples,levels,hierarchy,umap,tsne,qh,qu,qt,manifest]=await Promise.all([
    read<Sample[]>('samples'),read<NodeXY[]>('levels'),read<Branch[]>('hierarchy'),
    read<Point[]>('umap'),read<Point[]>('tsne'),read<Quality[]>('quality-humap'),
    read<Quality[]>('quality-umap'),read<Quality[]>('quality-tsne'),read<FixtureData['manifest']>('manifest')
  ])
  const index=indexHierarchy({samples,levels,hierarchy})
  if (Boolean(manifest.synthetic)!==(b.mode==='fixture') || manifest.n!==samples.length ||
      (b.mode!=='fixture' && manifest.dataset!==b.dataset)) throw Error('数据批次或样本数不符')
  for(const points of [umap,tsne]){
    if(points.length!==samples.length || new Set(points.map(p=>p.id)).size!==samples.length ||
      points.some(p=>!index.labels.has(p.id)||!Number.isFinite(p.x)||!Number.isFinite(p.y)))
      throw Error('基线坐标与样本表不匹配')
  }
  if(manifest.thumbnails==='thumbnails.json') registerImages(baseUrl(b),await read<Record<string,string>>('thumbnails'))
  const representatives = manifest.representatives === 'representatives.json'
    ? await read<Record<string,string>>('representatives') : {}
  if (manifest.representatives && hierarchy.some(b=>!b.member_ids.includes(representatives[b.node_id])))
    throw Error('代表样本与分支成员不符')
  return {representatives,samples,levels,hierarchy,index,umap,tsne,manifest,quality:{humap:qh,umap:qu,tsne:qt}}
}
