// Reusable scatter plot for one projection. Brush sends IDs only; every plot
// highlights the same IDs via the shared state. Focus marks one sample across plots.
import React, { useMemo, useRef, useState } from 'react'
import type { Method, Point } from '../contract'
import { useStore } from '../store/StoreProvider'
import { LABEL_CN, LABELS, METHOD_NAMES, PALETTE, labelIndex } from '../store/data'

const W = 270
const H = 250
const PAD = 14

const errorColor = (v: number) =>
  `rgb(${Math.round(255 - 55 * v)},${Math.round(235 - 185 * v)},${Math.round(180 - 148 * v)})`

type Props = { method: Method; index: number }

export function ScatterPlot({ method, index }: Props) {
  const { state, actions, derived } = useStore()
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const vp = state.viewports[method]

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
  if (!geom) return null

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
    const id = target.getAttribute('data-id') ?? undefined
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
          return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1
        })
        .map((p) => p.id)
      actions.brush(ids)
      actions.filterClass(null)
    } else if (down.id && derived.baseIds.includes(down.id)) {
      actions.focus(down.id)
      actions.changeMethod(method)
    }
  }

  const onWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault()
    const cur = vp?.scale ?? 1
    const next = Math.min(4, Math.max(0.5, cur * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
    actions.setViewport(method, { x: vp?.x ?? 0, y: vp?.y ?? 0, scale: next })
  }

  const ordered = useMemo(
    () => points.slice().sort((a, b) => Number(a.id === state.focusId) - Number(b.id === state.focusId)),
    [points, state.focusId],
  )

  return (
    <div className="chart-card">
      <div className="chart-head">
        <button
          className={`chip ${state.method === method ? 'on' : ''}`}
          onClick={() => actions.changeMethod(method)}
          title="设为当前评价方法（影响近邻与误差着色）"
        >
          {METHOD_NAMES[index]}
        </button>
        <button className="mini" onClick={() => actions.setViewport(method, { x: 0, y: 0, scale: 1 })} title="复位缩放">
          适配
        </button>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onWheel={onWheel}
        className="plot"
      >
        {ordered.map((p) => {
          const s = toScreen(p)
          const v = derived.errorOf(p.id, method, state.k)
          const color =
            state.colorMode === 'error'
              ? errorColor(v)
              : PALETTE[labelIndex(derived.labelOf(p.id))] ?? '#888'
          const isFocus = p.id === state.focusId
          const isHover = p.id === state.hoverId
          const on = active.has(p.id)
          return (
            <circle
              key={p.id}
              data-id={p.id}
              cx={s.x}
              cy={s.y}
              r={isFocus ? 7 : isHover ? 5.5 : 4.3}
              opacity={on ? 1 : 0.12}
              fill={color}
              stroke={isFocus ? '#122936' : 'white'}
              strokeWidth={isFocus ? 2.5 : 0.7}
              onMouseEnter={() => actions.hover(p.id)}
              onMouseLeave={() => actions.hover(null)}
            >
              <title>
                {p.id} · {LABEL_CN[derived.labelOf(p.id)] ?? derived.labelOf(p.id)} · 误差 {Math.round(v * 100)}%
              </title>
            </circle>
          )
        })}
        {drag && drag.w > 2 && drag.h > 2 && (
          <rect
            x={drag.x}
            y={drag.y}
            width={drag.w}
            height={drag.h}
            fill="#15726922"
            stroke="#157269"
            strokeWidth={1}
          />
        )}
      </svg>
      <div className="chart-foot">
        {state.hoverId ? (
          <span>
            悬停 {state.hoverId} · {LABEL_CN[derived.labelOf(state.hoverId)] ?? derived.labelOf(state.hoverId)} ·{' '}
            {METHOD_NAMES[index]} 误差 {Math.round(derived.errorOf(state.hoverId, method, state.k) * 100)}%
          </span>
        ) : (
          <span>{LABELS.map((l, i) => (
            <span key={l} style={{ color: PALETTE[i], marginRight: 8 }}>● {LABEL_CN[l]}</span>
          ))}</span>
        )}
      </div>
    </div>
  )
}
