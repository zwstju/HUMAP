import { useRef, useState } from 'react'
import { useStore } from './store/StoreProvider'
import { baseUrl, batchKey, batchTitle, LABEL_CN, METHODS, METHOD_NAMES } from './store/data'
import { ScatterPlot } from './views/ScatterPlot'
import { QualitySlot } from './views/Slots'
import HierarchyView from './views/HierarchyView'
import { classColor } from './views/hierarchy'
import NeighborView from './views/NeighborView'
import { BranchComparison } from './views/BranchComparison'
import SampleCard from './views/SampleCard'

export default function App() {
  const {data,loading,error,state,actions,derived,batches,snapshot,locatedId}=useStore()
  const fileRef=useRef<HTMLInputElement>(null)
  const [query,setQuery]=useState('')
  const [notice,setNotice]=useState('')
  const [resetId,setResetId]=useState(0)
  const clear=()=>{setQuery('');setNotice('');setResetId(k=>k+1)}
  if(loading)return <div className="loading">正在读取样本、层级和投影…</div>
  if(error||!data)return <div className="loading error">载入失败　{error}
    <button onClick={()=>actions.changeMode('fixture')}>回到模拟联调</button></div>
  const {index,manifest}=data
  const url=baseUrl(state)
  const nodes=derived.projection.filter(n=>n.highlighted && n.branch)
  const one=nodes.length===1?nodes[0].branch:undefined
  function save(){
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}))
    link.download='state.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  async function restore(file:File){
    try{actions.importState(JSON.parse(await file.text()));clear()}
    catch(e){setNotice(e instanceof Error?e.message:'无效状态文件')}
  }
  function locate(){
    const key=query.trim()
    const node=derived.projection.find(n=>n.related&&n.point.node_id.toUpperCase()===key.toUpperCase())
    if(node?.branch){
      actions.filterClass(null);actions.brush(node.branch.member_ids);setNotice('')
    }else if(derived.coverageIds.includes(key)){
      actions.clearSelection();actions.focus(key);setNotice('')
    }else setNotice('请检查编号和当前层级范围')
  }
  return <div className="app">
    <header className="mainbar">
      <h1>HUMAP <span>层级与近邻</span></h1>
      <div className="toolbar">
        <label className="sel">数据
          <select aria-label="数据集" value={batchKey(state)} onChange={e=>{
            clear();actions.changeBatch(batches.find(b=>batchKey(b)===e.target.value)!)
          }}>
            {batches.map(b=><option key={batchKey(b)} value={batchKey(b)}>{batchTitle(b)}</option>)}
          </select>
        </label>
        <span className="group">评价 k
          {([5,15,30] as const).map(k=><button className={state.k===k?'chip on':'chip'}
            key={k} onClick={()=>actions.changeK(k)}>{k}</button>)}
        </span>
        <button className="chip" onClick={()=>actions.changeColorMode(state.colorMode==='error'?'label':'error')}>
          {state.colorMode==='error'?'按类别着色':'按误差着色'}</button>
        <button className="chip" onClick={()=>{actions.reset();clear()}}>重置</button>
        <button className="mini" onClick={save}>导出状态</button>
        <button className="mini" onClick={()=>fileRef.current?.click()}>导入状态</button>
        <input type="file" accept=".json" ref={fileRef} hidden onChange={e=>{
          if(e.target.files?.[0])void restore(e.target.files[0]);e.target.value=''
        }}/>
      </div>
    </header>
    <div className="notice">{state.mode==='fixture'?'模拟联调 · 96 个合成样本，仅供交互验证':
      batchTitle(state)+' · '+manifest.n+' 个样本 · '+manifest.dims+' 维 · '+manifest.baseline_source}
      <span>目录箭头只展开分支，点击编号或代表点进入下一层。</span></div>
    <main className="layout">
      <div className="left-rail">
        <HierarchyView key={resetId} index={index} state={state} actions={actions}/>
        <SampleCard key={url} id={state.focusId} baseUrl={url}/>
      </div>
      <div className="stage">
        <div className="legend-row">
          <form onSubmit={e=>{e.preventDefault();locate()}}>
            <input type="search" aria-label="定位编号" value={query} onChange={e=>setQuery(e.target.value)}
              placeholder="代表点编号或底层样本 ID"/>
            <button className="mini">定位</button>
          </form>
          {one && <button className="chip on" onClick={()=>{actions.drill(one);setQuery('')}}>下钻 {one.node_id}</button>}
          {state.mode==='fixture' && <button className="mini" onClick={()=>{
            if(!derived.coverageIds.includes('M007'))actions.reset()
            actions.clearSelection();actions.focus('M007');setQuery('M007');setNotice('')
          }}>查看 M007</button>}
          <span className="count">{derived.activeIds.length} / {derived.allIds.length} 个底层样本</span>
          <button className="mini" onClick={actions.clearSelection}>清除框选与类别</button>
          {notice&&<span role="alert">{notice}</span>}
        </div>
        <div className="cat">{index.categories.map(label=><button key={label} aria-pressed={state.activeClass===label}
          onClick={()=>actions.filterClass(label)}><i style={{background:classColor(index,label)}}/>{LABEL_CN[label]??label}</button>)}
          {state.colorMode==='error'&&<span>底层误差 0% <i className="ramp"/> 100%</span>}
        </div>
        <div className="charts">{METHODS.map((m,i)=><ScatterPlot method={m} index={i} key={m}/>)}</div>
        <div className="method-line">
          评价方法　<b>{METHOD_NAMES[METHODS.indexOf(state.method)]}</b>
          <span>焦点　{state.focusId??'未选'}</span>
          {locatedId&&<span>核验邻居　{locatedId}</span>}
          <span>拖动框选，滚轮缩放。黑圈标记焦点，橙圈标记邻居。</span>
        </div>
        <BranchComparison/>
        <details className="samples"><summary>查看底层 ID 与类别（{derived.activeIds.length}）</summary>
          <div>{derived.activeIds.map(id=><button className="mini" key={id} onClick={()=>actions.focus(id)}>
            {id}　{LABEL_CN[derived.labelOf(id)]??derived.labelOf(id)}</button>)}</div>
        </details>
        <QualitySlot/>
      </div>
    </main>
    <NeighborView state={state} actions={actions} scopeIds={derived.coverageIds} baseUrl={url}
      inspectedId={locatedId} onLocate={actions.locate}/>
    <footer>误差 = 1 − 共同近邻数 / k。近邻在完整底层计算，筛选只改变统计范围。</footer>
  </div>
}
