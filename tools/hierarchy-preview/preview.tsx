import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Actions, State, Point, Method } from '../../web/src/contract'
import HierarchyView from '../../web/src/views/HierarchyView'
import { back, classColor, composition, drill, expandBrush, indexHierarchy, selection } from '../../web/src/views/hierarchy'
import type { HierarchyData, Navigation } from '../../web/src/views/hierarchy'
import { Plot } from './Plot'
import type { Dot } from './Plot'
import './preview.css'

type Batch = HierarchyData & Pick<State,'mode'|'dataset'|'run'> & {
  representatives: Record<string,string>; umap?:Point[]; tsne?:Point[]
}
const data:Batch[] = JSON.parse(document.getElementById('data')!.textContent!)
const batchLabel = (d:Batch) => d.mode === 'fixture' ? '模拟联调' :
  ({fashion:'Fashion-MNIST',mnist:'MNIST',pbmc:'PBMC 3k'}[d.dataset] ?? d.dataset)+' / '+d.mode+' / '+d.run

function Explorer({dataSet:d,switchTo}:{dataSet:Batch;switchTo:(n:number)=>void}) {
  const index = useMemo(()=>indexHierarchy(d),[d])
  const initial = ():Navigation => ({state:{
    mode:d.mode, dataset:d.dataset, run:d.run, path:[], level:index.top, selectedIds:null,
    viewports:{}, focusId:null, hoverId:null, k:15, activeClass:null, colorMode:'label', method:'humap',
  },history:[]})
  const [nav,setNav]=useState(initial)
  const [query,setQuery]=useState('')
  const [error,setError]=useState('')
  const [revision,setRevision]=useState(0)
  const {state}=nav
  const {active, projection}=selection(index,state)
  const activeNodes=projection.filter(n=>n.highlighted && n.branch)
  const one=activeNodes.length===1 ? activeNodes[0].branch : undefined
  useEffect(()=>{ document.title='HUMAP 层级导航 · '+batchLabel(d) },[d])
  function update(fields:Partial<State>){
    setNav(n=>({...n,state:{...n.state,...fields}}))
  }
  const actions:Actions={
    drill:b=>{setNav(n=>drill(n,index,b));setQuery('');setError('')},
    back:()=>{setNav(back);setQuery('');setError('')},
    reset:()=>{setNav(initial());setQuery('');setError('');setRevision(i=>i+1)},
    hover:hoverId=>update({hoverId}),focus:focusId=>update({focusId}),
    brush:ids=>update({selectedIds:ids, focusId:null}),
    changeMethod:method=>update({method}),changeK:k=>update({k}),
    filterClass:activeClass=>update({activeClass}),
  }
  function locate() {
    const node=projection.find(n=>n.related && n.point.node_id.toLowerCase()===query.trim().toLowerCase())
    if(!node) {setError('当前分支没有这个编号');return}
    setError('')
    update({selectedIds:expandBrush(index,[node.point.node_id]),activeClass:null, focusId:node.point.id??null})
  }
  function save() {
    const file=new Blob([JSON.stringify({...state, history:nav.history},null,2)],{type:'application/json'})
    const link=document.createElement('a')
    link.href=URL.createObjectURL(file);link.download='state.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),500)
  }
  async function restore(file:File) {
    try {
      const {history,...snapshot}=JSON.parse(await file.text())
      if(snapshot.dataset!==d.dataset || snapshot.run!==d.run || snapshot.mode!==d.mode)
        throw Error('请先选择对应的数据批次')
      if(!Array.isArray(history)||history.length!==snapshot.path.length)throw Error('请使用本页保存的状态')
      for(const s of [...history,snapshot]){
        selection(index,s)
        if(s.selectedIds?.some((id:string)=>!index.labels.has(id)))throw Error('样本 ID 不匹配')
      }
      setNav({state:snapshot,history});setError('');setQuery('')
    } catch(e) {setError(e instanceof Error ? e.message : '状态文件无效')}
  }
  function chart(name:Method) {
    const dots:Dot[]= name==='humap' ? projection.map(({point,highlighted,related})=>
      ({...point,key:point.node_id,lit:highlighted,related})) :
      (d[name]??[]).map(p=>({...p,key:p.id,lit:active.has(p.id),related:true}))
    if(!dots.length)return <section className="plot unavailable">{name==='tsne'?'t-SNE':'UMAP'} 坐标待接入</section>
    return <Plot {...{dots,name,state,index}}
      zoom={v=>update({viewports:{...state.viewports,[name]:v}})}
      select={keys=>actions.brush(name==='humap'?expandBrush(index,keys):keys)}
      pick={dot=>{
        if(dot.id) {if(active.has(dot.id))actions.focus(dot.id)}
        else actions.brush(expandBrush(index,[dot.key]))
      }}/>
  }
  return <>
    <header className="mast">
      <h1>HUMAP <span>层级导航</span></h1>
      <select aria-label="数据集" value={data.indexOf(d)} onChange={e=>switchTo(Number(e.target.value))}>
        {data.map((item,i)=><option key={i} value={i}>{batchLabel(item)}　{item.samples.length} 个样本</option>)}
      </select>
      <div className="files">
        <button onClick={save}>保存状态</button>
        <label>重放状态<input type="file" accept=".json" onChange={e=>{
          const file=e.target.files?.[0]; if(file)void restore(file);e.target.value=''
        }}/></label>
        <button onClick={actions.reset}>重置</button>
      </div>
    </header>
    <div className="workspace">
      <HierarchyView key={revision} index={index} actions={actions} state={state}/>
      <main>
        <div className="toolbar">
          <form onSubmit={e=>{e.preventDefault();locate()}}>
            <input aria-label="当前层编号" value={query} onChange={e=>setQuery(e.target.value)}
              placeholder={state.level?'输入当前层代表点编号':'输入底层样本 ID'}/>
            <button>选中</button>
          </form>
          <button className="primary" disabled={!one} onClick={()=>one&&actions.drill(one)}>下钻 {one?.node_id}</button>
          <button onClick={()=>{actions.brush(null);setQuery('');setError('')}}>清除框选</button>
          <span>焦点　{state.focusId??'未选'}</span>
          {error && <span role="alert">{error}</span>}
        </div>
        <div className="legend">
          {index.categories.map(label=><button key={label} aria-pressed={state.activeClass===label}
            onClick={()=>actions.filterClass(state.activeClass===label?null:label)}>
            <i style={{background:classColor(index,label)}}/>{label}
          </button>)}
        </div>
        <div className="plots">{chart('humap')}{chart('umap')}{chart('tsne')}</div>
        <div className="summary">
          <strong>选中 {active.size} 个样本</strong>
          {composition(active,index).map(c=><span key={c.label}>
            <i style={{background:classColor(index,c.label)}}/>{c.label}　{c.n}（{(100*c.n/active.size).toFixed(1)}%）
          </span>)}
        </div>
        {!!state.level && <div className="detail">
          <table><thead><tr><th>关联代表点</th><th>代表样本类别</th><th>覆盖数</th><th>分支内类别及占比</th></tr></thead>
          <tbody>{activeNodes.map(({branch:b})=>{
            const id=b!.node_id, members=b!.member_ids
            return <tr key={id}><td><button onClick={()=>actions.drill(b!)}>{id} 下钻</button></td>
              <td title={d.representatives[id]}>{index.labels.get(d.representatives[id])??'模拟点'}</td>
              <td>{members.length}</td><td>{composition(members,index).map(c=>
                <span key={c.label}><i style={{background:classColor(index,c.label)}}/>{c.label} {c.n}（{(100*c.n/members.length).toFixed(1)}%）</span>)}</td></tr>
          })}</tbody></table>
        </div>}
        <details><summary>查看底层样本 ID（{active.size}）</summary>
          <div className="ids">{[...active].map(id=><button key={id} onClick={()=>actions.focus(id)}>{id}</button>)}</div>
        </details>
      </main>
    </div>
  </>
}
function App(){
  const [batch,setBatch]=useState(0)
  return <Explorer key={batch} dataSet={data[batch]} switchTo={setBatch}/>
}
createRoot(document.getElementById('root')!).render(<App/>)
