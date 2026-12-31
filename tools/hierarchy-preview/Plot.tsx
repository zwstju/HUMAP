import { useMemo, useRef, useLayoutEffect, useState } from 'react'
import type { PointerEvent } from 'react'
import type { Method, State } from '../../web/src/contract'
import { classColor, composition } from '../../web/src/views/hierarchy'
import type { HierarchyIndex } from '../../web/src/views/hierarchy'

type Camera = { x: number; y: number; scale: number }
export type Dot = { key: string; x:number; y:number; id?:string; lit:boolean; related:boolean }
type Props = {
  name:Method; state:State; index:HierarchyIndex; dots:Dot[]
  zoom:(camera:Camera)=>void; select:(keys:string[])=>void
  pick:(dot:Dot)=>void
}

export function Plot({name, state, index, dots, zoom, select, pick}:Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({width:320,height:300})
  const [start,setStart] = useState<number[]>()
  const [end,setEnd] = useState<number[]>()
  const [tip,setTip] = useState('')
  const camera = state.viewports[name] ?? {x:0,y:0,scale:1}
  const {width:w,height:h} = box
  const {scale,x,y} = camera
  const upper = name === 'humap' && state.level > 0
  const lit = dots.filter(d => d.lit)
  useLayoutEffect(()=>{
    const observer = new ResizeObserver(([{contentRect:r}]) => setBox({width:r.width,height:r.height}))
    observer.observe(canvas.current!)
    return () => observer.disconnect()
  },[])
  const {layout, factor} = useMemo(()=>{
    const xs=dots.map(d=>d.x), ys=dots.map(d=>d.y)
    const left=Math.min(...xs), bottom=Math.min(...ys)
    const dx=Math.max(...xs)-left, dy=Math.max(...ys)-bottom
    const factor=Math.min((w-56)/(dx||1),(h-56)/(dy||1))
    const layout = dots.map(d=>({
      ...d, u:w/2+(d.x-left-dx/2+x)*factor*scale,
      v:h/2-(d.y-bottom-dy/2-y)*factor*scale,
    })).sort((a,b)=>Number(a.lit)-Number(b.lit))
    return {layout, factor}
  },[dots,w,h,scale,x,y])
  useLayoutEffect(()=>{
    const c=canvas.current!
    const ratio=window.devicePixelRatio||1
    c.width=w*ratio; c.height=h*ratio
    const ctx=c.getContext('2d')!
    ctx.scale(ratio,ratio)
    ctx.font='600 12px Segoe UI, sans-serif'
    ctx.textAlign='center'
    const showLabels=upper && lit.length<=20
    const visible=layout.filter(d=>d.lit)
    for (const d of layout) {
      const {u,v}=d
      const focus=d.id && d.id===state.focusId
      if (u < -12 || u>w+12 || v < -12 || v>h+12) continue
      const b=index.branches.get(d.key)
      const nearest=showLabels && d.lit ? Math.min(...visible.filter(p=>p!==d).map(p=>Math.hypot(p.u-u,p.v-v))) : Infinity
      const r=upper ? (showLabels && d.lit ? Math.min(9,Math.max(4,nearest/2-1)) : Math.max(3.4, Math.min(8, Math.sqrt(b!.member_ids.length)*.85))) :
        (lit.length<150 || dots.length<500 ? 3.8 : 1.85)
      ctx.globalAlpha=d.lit ? .94 : .45
      if (upper && d.lit && b) {
        let a=-Math.PI/2
        for (const part of composition(b.member_ids,index)) {
          const stop=a+2*Math.PI*part.n/b.member_ids.length
          ctx.fillStyle=classColor(index,part.label)
          ctx.beginPath(); ctx.moveTo(u,v); ctx.arc(u,v,r,a,stop);ctx.fill()
          a=stop
        }
      } else {
        ctx.fillStyle=d.lit && d.id ? classColor(index,index.labels.get(d.id)!) : '#b1c1cc'
        ctx.beginPath();ctx.arc(u,v,d.lit ? r : 1.7,0,Math.PI*2);ctx.fill()
      }
      if (d.lit && (upper || dots.length<500)) {
        ctx.strokeStyle='#fff';ctx.lineWidth=1
        ctx.beginPath();ctx.arc(u,v,r,0,Math.PI*2);ctx.stroke()
      }
      if (focus) {
        ctx.globalAlpha=1;ctx.strokeStyle='#102636';ctx.lineWidth=2
        ctx.beginPath();ctx.arc(u,v,8,0,Math.PI*2);ctx.stroke()
      }
    }
    // Move labels only. The plotted coordinates are always the exported ones.
    if(showLabels) {
      const used:number[][]=[]
      ctx.globalAlpha=1
      ctx.textBaseline='middle'
      for(const d of visible){
        const offsets=[[0,-18],[0,18],[-30,0],[30,0],[-26,-18],[26,18],[-26,18],[26,-18]]
        for(const [du,dv] of offsets){
          const a=d.u+du, b=d.v+dv
          if(a<17 || a>w-17 || b<7 || b>h-7)continue
          if(used.some(([m,n])=>Math.abs(a-m)<34 && Math.abs(b-n)<15) ||
            visible.some(p=>Math.abs(a-p.u)<25 && Math.abs(b-p.v)<16))continue
          used.push([a,b])
          ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.strokeText(d.key,a,b)
          ctx.fillStyle='#162d46';ctx.fillText(d.key,a,b)
          break
        }
      }
    }
    if(start && end){
      ctx.fillStyle='#007d701c';ctx.strokeStyle='#007d70';ctx.lineWidth=1
      ctx.fillRect(start[0],start[1],end[0]-start[0],end[1]-start[1])
      ctx.strokeRect(start[0],start[1],end[0]-start[0],end[1]-start[1])
    }
  },[layout,state.focusId,index,upper,dots.length,lit.length,start,end,w,h])

  function position(e:PointerEvent<HTMLCanvasElement>){
    const rect=e.currentTarget.getBoundingClientRect()
    return [e.clientX-rect.left,e.clientY-rect.top]
  }
  function closest([a,b]:number[]){
    let winner:Dot|undefined, best=upper ? 13 : 8
    for(const d of layout){
      const dist=Math.hypot(d.u-a,d.v-b)
      if(d.related && dist<=best){winner=d;best=dist}
    }
    return winner
  }
  function finish(e:PointerEvent<HTMLCanvasElement>){
    if(!start)return
    const [a,b]=position(e)
    if(Math.hypot(a-start[0],b-start[1])<4){
      const hit=closest([a,b])
      if(hit)pick(hit)
    }else{
      select(layout.filter(d=>d.related && (d.u-a)*(d.u-start[0])<=0 &&
        (d.v-b)*(d.v-start[1])<=0).map(d=>d.key))
    }
    setStart(undefined);setEnd(undefined)
  }
  function fit(){
    const hits=layout.filter(d=>d.lit)
    const us=hits.map(d=>(d.u-w/2)/scale-x*factor)
    const vs=hits.map(d=>(d.v-h/2)/scale-y*factor)
    const left=Math.min(...us),top=Math.min(...vs)
    const dx=Math.max(...us)-left,dy=Math.max(...vs)-top
    const s=Math.min(50,(w-80)/(dx||1),(h-90)/(dy||1))
    zoom({scale:s,x:-(left+dx/2)/factor,y:-(top+dy/2)/factor})
  }
  return <section className={'plot '+name} data-method={name} data-lit={lit.length}>
    <div className="plotHeading"><strong>{name==='tsne'?'t-SNE':name.toUpperCase()}</strong>
      <span>L{name==='humap' ? state.level : 0}　{lit.length} / {dots.length} {upper?'个代表点':'个样本'}</span>
      <button disabled={!lit.length} onClick={fit}>放大选区</button>
      <button onClick={()=>zoom({x:0,y:0,scale:1})}>全图</button>
    </div>
    <canvas ref={canvas} aria-label={name+' 投影'} data-scale={scale}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);setStart(position(e));setTip('')}}
      onPointerLeave={()=>setTip('')} onPointerCancel={()=>{setStart(undefined);setEnd(undefined)}}
      onPointerMove={e=>{
        const p=position(e)
        if(start){setEnd(p);return}
        const d=closest(p)
        if(!d){setTip('');return}
        const br=index.branches.get(d.key)
        setTip(br ? d.key+'　'+composition(br.member_ids,index).map(c=>c.label+' '+c.n).join(' / ') :
          d.id+'　'+index.labels.get(d.id!))
      }}
      onPointerUp={finish}/>
    <div className="plotFoot">{tip || (upper?'扇区表示覆盖样本的类别组成，点击查看成员':'点击样本定位，拖动框选')}</div>
  </section>
}
