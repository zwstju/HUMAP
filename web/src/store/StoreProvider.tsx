import React, { createContext, useContext, useMemo, useState } from 'react'
import type { Actions, Method, Point, Quality, State } from '../contract'
import { batchKey, catalog, fixture, loadData, METHODS, type Batch, type FixtureData } from './data'
import { back, drill, selection, type Navigation } from '../views/hierarchy'

export const initialState: State = {
  ...fixture, viewports:{}, method:'humap', k:5, level:2, path:[], selectedIds:null,
  focusId:null, activeClass:null, hoverId:null, colorMode:'label',
}
type Snapshot = State & { history?:State[]; locatedId?:string|null; input_sha256?:string }
export type ExtraActions = {
  changeMode:(mode:State['mode'])=>void
  changeDataset:(dataset:string)=>void
  changeBatch:(b:Batch)=>void
  changeColorMode:(color:State['colorMode'])=>void
  setViewport:(method:Method,vp:{x:number;y:number;scale:number})=>void
  clearSelection:()=>void
  importState:(next:Snapshot)=>void
  locate:(id:string|null)=>void
}
export type StoreActions = Actions & ExtraActions
export type Derived = {
  allIds:string[]; coverageIds:string[]; baseIds:string[]; activeIds:string[]
  points:Record<Method,Point[]>
  qualityByK:Record<Method,Record<number,Record<string,Quality>>>
  labelOf:(id:string)=>string
  errorOf:(id:string,method:Method,k:State['k'])=>number
  projection:ReturnType<typeof selection>['projection']
}
export type StoreValue = {
  data:FixtureData|null; loading:boolean; error:string|null; state:State
  actions:StoreActions; derived:Derived; batches:Batch[]; snapshot:Snapshot; locatedId:string|null
}
const StoreContext=createContext<StoreValue|null>(null)

function fresh(batch:Batch,top:number):Navigation {
  return {state:{...initialState,mode:batch.mode,dataset:batch.dataset,run:batch.run,level:top},history:[]}
}

// Confirm every parent edge and ID against the currently loaded run before replay.
// Old evidence states have a flat L0 path. With no path the hierarchy starts at the top.
function restore(next:Snapshot, batch:Batch, data:FixtureData) {
  const {index}=data
  const check=(s:State, path:string[]):State=>{
    if(batchKey(s)!==batchKey(batch) || !Array.isArray(s.path) || JSON.stringify(path)!==JSON.stringify(s.path) ||
      !METHODS.includes(s.method) || ![5,15,30].includes(s.k) || !['error','label'].includes(s.colorMode) ||
      (s.activeClass!==null && !index.categories.includes(s.activeClass)) ||
      (s.focusId!==null && !index.labels.has(s.focusId)) ||
      (s.selectedIds!==null && (!Array.isArray(s.selectedIds) || s.selectedIds.some(id=>!index.labels.has(id)))) ||
      !s.viewports || Object.entries(s.viewports).some(([m,v])=>!METHODS.includes(m as Method) ||
        ![v.x,v.y,v.scale].every(Number.isFinite) || v.scale<=0))
      throw Error('状态文件与当前批次或层级不匹配')
    const state:State={...fresh(batch,index.top).state,path,level:index.top-path.length,
      focusId:s.focusId,selectedIds:s.selectedIds===null?null:[...new Set(s.selectedIds)],
      activeClass:s.activeClass,method:s.method,k:s.k,colorMode:s.colorMode,viewports:s.viewports}
    selection(index,state)
    return state
  }
  if(next.input_sha256 && next.input_sha256!==data.manifest.input_sha256) throw Error('输入版本不匹配')
  const state=check(next,next.path)
  let nav=fresh(batch,index.top)
  for(const key of state.path) {
    const node=index.branches.get(key)
    if(!node||node.level!==nav.state.level)throw Error('路径含无效节点')
    nav=drill(nav,index,node)
  }
  if(next.history && next.history.length!==state.path.length)throw Error('历史层数不匹配')
  const history=next.history?.map((s,i)=>check(s,state.path.slice(0,i))) ?? nav.history
  return {state,history}
}

export function StoreProvider({children}:{children:React.ReactNode}) {
  const [batch,setBatch]=useState<Batch>(fixture)
  const [batches,setBatches]=useState<Batch[]>([fixture])
  const [data,setData]=useState<FixtureData|null>(null)
  const [error,setError]=useState<string|null>(null)
  const [nav,setNav]=useState<Navigation>(()=>fresh(fixture,2))
  const [locatedId,setLocated]=useState<string|null>(null)
  const {state}=nav
  React.useEffect(()=>{
    let alive=true
    catalog().then(list=>{if(alive)setBatches(list)}).catch(()=>{if(alive)setBatches([fixture])})
    return ()=>{alive=false}
  },[])
  React.useEffect(()=>{
    const abort=new AbortController()
    loadData(batch,abort.signal).then(d=>{
      if(abort.signal.aborted)return
      setNav(fresh(batch,d.index.top)); setData(d)
    }).catch(e=>{if(!abort.signal.aborted)setError(String(e))})
    return ()=>abort.abort()
  },[batch])

  const actions=useMemo<StoreActions>(()=>{
    const patch=(fields:Partial<State>)=>setNav(n=>({...n,state:{...n.state,...fields}}))
    const changeBatch=(b:Batch)=>{
      if(batchKey(b)===batchKey(batch) && !error)return
      setData(null);setError(null);setLocated(null);setNav(fresh(b,2));setBatch({...b})
    }
    return {
      changeBatch,
      changeMode:mode=>changeBatch(batches.find(b=>b.mode===mode)??batch),
      changeDataset:id=>changeBatch(batches.find(b=>b.dataset===id && b.mode===batch.mode)??batch),
      brush:ids=>{setLocated(null); patch({selectedIds:ids===null?null:[...new Set(ids)],focusId:null,hoverId:null})},
      focus:id=>{setLocated(null);patch({focusId:id,hoverId:null})},
      hover:id=>patch({hoverId:id}),
      locate:setLocated,
      filterClass:label=>setNav(n=>({...n,state:{...n.state,activeClass:n.state.activeClass===label?null:label}})),
      drill:node=>{setLocated(null);if(data)setNav(n=>drill(n,data.index,node))},
      back:()=>{setLocated(null);setNav(back)},
      reset:()=>{setLocated(null);setNav(fresh(batch,data?.index.top??2))},
      changeK:k=>patch({k}),
      changeMethod:method=>{setLocated(null);patch({method,hoverId:null})},
      changeColorMode:colorMode=>patch({colorMode}),
      setViewport:(method,vp)=>setNav(n=>({...n,state:{...n.state,
        viewports:{...n.state.viewports,[method]:vp}}})),
      clearSelection:()=>patch({selectedIds:null,activeClass:null}),
      importState:next=>{
        if(!data)throw Error('尚未加载样本')
        if(next.locatedId && !data.index.labels.has(next.locatedId))throw Error('核验邻居 ID 无效')
        const restored=restore(next,batch,data)
        setNav(restored);setLocated(next.locatedId??null)
      },
    }
  },[data,batch,batches,error])

  const qualityByK=useMemo(()=>{
    const out:Derived['qualityByK']={humap:{},umap:{},tsne:{}}
    if(data)for(const m of METHODS)for(const q of data.quality[m]){
      const rows=out[m][q.k]??(out[m][q.k]=Object.create(null))
      rows[q.id]=q
    }
    return out
  },[data])
  const derived=useMemo<Derived>(()=>{
    const labelOf=(id:string)=>data?.index.labels.get(id)??''
    const errorOf=(id:string,m:Method,k:State['k'])=>qualityByK[m][k]?.[id]?.error??NaN
    if(!data)return {qualityByK,labelOf,errorOf,points:{humap:[],umap:[],tsne:[]},
      allIds:[],coverageIds:[],baseIds:[],activeIds:[],projection:[]}
    const {coverage,brushed,active,projection}=selection(data.index,state)
    const humap=projection.map(({point:p})=>({id:p.level===0?p.id!:p.node_id,x:p.x,y:p.y}))
    return {qualityByK,labelOf,errorOf,points:{humap,umap:data.umap,tsne:data.tsne},
      allIds:[...data.index.labels.keys()],coverageIds:[...coverage],baseIds:[...brushed],activeIds:[...active],projection}
  },[data,qualityByK,state.path,state.level,state.selectedIds,state.activeClass])
  const snapshot={...state,history:nav.history,hoverId:null,locatedId,input_sha256:data?.manifest.input_sha256,
    viewportFormat:'ui-core-svg'}
  return <StoreContext.Provider value={{data,loading:!data&&!error,error,state,actions,derived,batches,snapshot,locatedId}}>
    {children}
  </StoreContext.Provider>
}

export function useStore(){
  const value=useContext(StoreContext)
  if(!value)throw Error('useStore 必须在 StoreProvider 内使用')
  return value
}
