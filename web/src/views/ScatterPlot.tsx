// Reusable scatter plot for one projection. Brush sends IDs only; every plot
// highlights the same IDs via the shared state. Focus marks one sample across plots.
import React, { useMemo, useRef, useState } from 'react'
import type { Method, Point } from '../contract'
import { useStore } from '../store/StoreProvider'
import { LABEL_CN, METHOD_NAMES } from '../store/data'

import { classColor, composition, expandBrush } from './hierarchy'

const W = 270
const H = 250
const PAD = 14

const errorColor = (v: number) =>
  `rgb(${Math.round(255 - 55 * v)},${Math.round(235 - 185 * v)},${Math.round(180 - 148 * v)})`

type Props = { method: Method; index: number }

export function ScatterPlot({ method, index }: Props) {
  const { state, actions, derived, data, locatedId } = useStore()
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const vp = state.viewports[method]
  React.useEffect(()=>{
    const target=svgRef.current
    const preventScroll=(e:WheelEvent)=>e.preventDefault()
    target?.addEventListener('wheel',preventScroll,{passive:false})
    return ()=>target?.removeEventListener('wheel',preventScroll)
  },[])

  const points = derived.points[method]
  const active = useMemo(() => new Set(derived.activeIds), [derived.activeIds])
  const geom = useMemo(() => {
    if (!points.length) return null
    const xs = points.map((p) => p.x)
    const ys = points.map((p) => p.y)
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2
    const span = Math.max(
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ) || 1
    const scale = (Math.min(W, H) - 2 * PAD) / span
    return { cx, cy, scale }
  }, [points])
  const upper=method==='humap' && state.level>0
  const related=useMemo(()=>new Set(derived.projection.filter(p=>p.related)
    .map(({point:p})=>p.level?p.node_id:p.id!)),[derived.projection])
  const lit=useMemo(()=>upper ? new Set(derived.projection.filter(n=>n.highlighted)
    .map(n=>n.point.node_id)) : active,[upper,derived.projection,active])
  const indexData=data!.index
  const members=(key:string)=>upper?indexData.branches.get(key)!.member_ids:[key]
  const marked=(key:string,id:string|null)=>!!id && (upper?members(key).includes(id):key===id)
  const ordered=useMemo(()=>points.slice().sort((a,b)=>{
    const rank=(id:string)=>Number(lit.has(id))+2*Number(marked(id,state.focusId))+4*Number(marked(id,locatedId))
    return rank(a.id)-rank(b.id)
  }),[points,lit,state.focusId,locatedId])
  if (!geom) return null
  const sizes=points.length>1000 ? 1.4 : points.length>250 ? 2.2 : 4.2
  function fitSelection(){
    const selected=points.filter(p=>lit.has(p.id))
    if (!selected.length || !geom) return
    const xs=selected.map(p=>p.x),ys=selected.map(p=>p.y)
    const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys)
    const span=Math.max(maxX-minX,maxY-minY)
    const scale=span?Math.min(100,(H-60)/(geom.scale*span)):5
    actions.setViewport(method,{x:(geom.cx-(minX+maxX)/2)*geom.scale*scale,
      y:((minY+maxY)/2-geom.cy)*geom.scale*scale,scale})
  }

  const toScreen = (p: Point) => ({
    x: W / 2 + (p.x - geom.cx) * geom.scale * (vp?.scale ?? 1) + (vp?.x ?? 0),
    y: H / 2 - (p.y - geom.cy) * geom.scale * (vp?.scale ?? 1) + (vp?.y ?? 0),
  })

  const xy = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    if (!svg) return { x: 0, y: 0 }
    const pt = svg.createSVGPoint()
    pt.x = e.clientX
    pt.y = e.clientY
    const ctm = svg.getScreenCTM()
    return ctm ? pt.matrixTransform(ctm.inverse()) : { x: 0, y: 0 }
  }

  const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const a = xy(e)
    svgRef.current?.setPointerCapture(e.pointerId)
    const target = e.target as Element
    const id = target.closest('[data-id]')?.getAttribute('data-id') ?? undefined
    setDrag({ x: a.x, y: a.y, w: 0, h: 0 })
    ;(svgRef.current as unknown as { __down?: { a: typeof a; id?: string } }).__down = { a, id }
  }

  const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag) return
    const a = xy(e)
    const down = (svgRef.current as unknown as { __down?: { a: typeof a } }).__down
    if (!down) return
    const b = a
    setDrag({
      x: Math.min(down.a.x, b.x),
      y: Math.min(down.a.y, b.y),
      w: Math.abs(b.x - down.a.x),
      h: Math.abs(b.y - down.a.y),
    })
  }

  const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const down = (svgRef.current as unknown as { __down?: { a: { x: number; y: number }; id?: string } }).__down
    setDrag(null)
    if (!down) return
    const b = xy(e)
    if (Math.hypot(b.x - down.a.x, b.y - down.a.y) > 4) {
      const x0 = Math.min(down.a.x, b.x)
      const x1 = Math.max(down.a.x, b.x)
      const y0 = Math.min(down.a.y, b.y)
      const y1 = Math.max(down.a.y, b.y)
      const ids = points
        .filter((p) => {
          const s = toScreen(p)
          return (!upper || related.has(p.id)) && s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1
        })
        .map((p) => p.id)
      actions.brush(upper?expandBrush(indexData,ids):ids)
    } else if (down.id && upper && related.has(down.id)) {
      actions.drill(indexData.branches.get(down.id)!)
    } else if (down.id && active.has(down.id)) {
      actions.focus(down.id)
      actions.changeMethod(method)
    }
  }

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    const cur=vp?.scale??1
    const scale=Math.min(100,Math.max(.5,cur*(e.deltaY<0?1.15:1/1.15)))
    const el=e.currentTarget
    const pt=el.createSVGPoint()
    pt.x=e.clientX;pt.y=e.clientY
    const center=pt.matrixTransform(el.getScreenCTM()!.inverse())
    const shift=(delta:number,offset:number)=>delta+(offset-delta)*scale/cur
    actions.setViewport(method,{x:shift(center.x-W/2,vp?.x??0),y:shift(center.y-H/2,vp?.y??0),scale})
  }
  const caption=(id:string)=>{
    if(upper){
      const breakdown=composition(members(id),indexData).map(p=>(LABEL_CN[p.label]??p.label)+' '+p.n)
      return id+' · 覆盖 '+members(id).length+' · '+breakdown.join(' / ')
    }
    const label=derived.labelOf(id)
    return id+' · '+(LABEL_CN[label]??label)+' · 误差 '+Math.round(derived.errorOf(id,method,state.k)*100)+'%'
  }
  return (
    <section className="chart-card" data-method={method} data-count={lit.size}>
      <div className="chart-head">
        <button className={state.method===method?'chip on':'chip'} onClick={()=>actions.changeMethod(method)}>
          {METHOD_NAMES[index]} · L{method==='humap'?state.level:0}
        </button>
        <button className="mini" disabled={!lit.size} onClick={fitSelection}>放大选区</button>
        <button className="mini" onClick={()=>actions.setViewport(method,{x:0,y:0,scale:1})}>适配</button>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} onPointerDown={onPointerDown}
        onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={()=>setDrag(null)}
        onWheel={onWheel} className="plot" aria-label={METHOD_NAMES[index]+' 投影'} data-scale={vp?.scale??1}>
        {ordered.map(p=>{
          const {x,y}=toScreen(p)
          const hit=lit.has(p.id)
          const focus=marked(p.id,state.focusId)
          const hover=marked(p.id,state.hoverId)||marked(p.id,locatedId)
          const parts=upper?composition(members(p.id),indexData):[]
          const r=upper?Math.min(9,3+Math.sqrt(members(p.id).length)*.6):
            (hit && lit.size<100 ? Math.max(3.2,sizes) : sizes)
          const fill=upper?classColor(indexData,parts[0].label):state.colorMode==='error'?
            errorColor(derived.errorOf(p.id,method,state.k)):classColor(indexData,derived.labelOf(p.id))
          let angle=-Math.PI/2
          return <g key={p.id} data-id={p.id} data-active={hit} data-focus={focus} data-locate={hover}
            opacity={hit||hover||focus?1:.12} onMouseEnter={()=>{if(!upper)actions.hover(p.id)}}
            onMouseLeave={()=>actions.hover(null)}>
            <title>{caption(p.id)}</title>
            <circle cx={x} cy={y} r={r} fill={hit||hover||focus?fill:'#758c9d'} stroke="white" strokeWidth={r<2?.2:.55}/>
            {(hit||hover||focus) && parts.length>1 && parts.map(part=>{
              const a=angle, delta=2*Math.PI*part.n/members(p.id).length
              angle+=delta
              return <path key={part.label} fill={classColor(indexData,part.label)}
                d={`M${x},${y} L${x+r*Math.cos(a)},${y+r*Math.sin(a)} A${r},${r} 0 ${delta>Math.PI?1:0} 1 ${x+r*Math.cos(angle)},${y+r*Math.sin(angle)} Z`}/>
            })}
            {(hover||focus) && <circle cx={x} cy={y} r={r+2} fill="none" stroke={focus?'#142f44':'#dd610f'} strokeWidth="1.7"/>}
            {upper && hit && lit.size<=12 && <text x={x} y={y-r-3} textAnchor="middle" fontSize={8}
              fill="#16364a" stroke="white" strokeWidth={2} paintOrder="stroke">{p.id}</text>}
          </g>
        })}
        {drag && <rect x={drag.x} y={drag.y} width={drag.w} height={drag.h} fill="#15726922" stroke="#157269" pointerEvents="none"/>}
      </svg>
      <div className="chart-foot">{lit.size} / {points.length} {upper?'个代表点 · 扇区为类别组成':'个样本'}
        {!upper && state.hoverId && <div>{caption(state.hoverId)}</div>}
      </div>
    </section>
  )
}
