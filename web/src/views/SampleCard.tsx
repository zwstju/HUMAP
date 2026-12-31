import { useEffect, useState, type CSSProperties } from 'react'
import type { Sample } from '../contract'
import { resource, imageUrl } from '../store/assets'

/**
 * 样本卡片：输入一个样本 ID，显示原图、类别和原始索引。
 * - 图像集（fashion / mnist）：显示 images/<id>.png、类别、编号、原始索引；
 * - PBMC：无图像，显示条码与参考注释；
 * - 模拟联调（fixture，无原图）：只显示编号、标签与行号。
 * 数据目录由 baseUrl 决定（默认 /fixture；正式数据如 /real/pilot/fashion/r1）。
 * 切换 ID 或数据目录会清掉上一张图的状态。
 */
export type SampleCardProps = {
  id: string | null
  /** 数据目录，如 /fixture 或 /real/pilot/fashion/r1 */
  baseUrl?: string
}

type Manifest = { dataset?: string; synthetic?: boolean; n?: number; dims?: number }
type Loaded = { manifest: Manifest; samples: Sample[] }
type Status = 'idle' | 'loading' | 'ready' | 'error'

const cache = new Map<string, Promise<Loaded>>()

function normalize(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '')
}

function loadData(baseUrl: string): Promise<Loaded> {
  const key = normalize(baseUrl)
  const hit = cache.get(key)
  if (hit) return hit
  const job = Promise.all([
    resource(`${key}/manifest.json`),
    resource(`${key}/samples.json`),
  ]).then(async ([mRes, sRes]) => {
    if (!mRes.ok || !sRes.ok) {
      throw new Error(`样本数据读取失败（manifest ${mRes.status}，samples ${sRes.status}）`)
    }
    const manifest = (await mRes.json()) as Manifest
    const samples = (await sRes.json()) as Sample[]
    return { manifest, samples }
  })
  cache.set(key, job)
  job.catch(() => cache.delete(key))
  return job
}

const boxStyle: CSSProperties = {
  border: '1px solid #d9dee7',
  borderRadius: 8,
  padding: 10,
  background: '#fff',
  font: '12px/1.6 system-ui, "Segoe UI", "Microsoft YaHei", sans-serif',
  color: '#1f2937',
  minWidth: 220,
}
const imageStyle: CSSProperties = {
  width: 72,
  height: 72,
  objectFit: 'contain',
  imageRendering: 'pixelated',
  background: '#f3f5f9',
  border: '1px solid #e2e8f0',
  borderRadius: 6,
  flex: '0 0 auto',
}
const placeholderStyle: CSSProperties = {
  ...imageStyle,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  color: '#64748b',
  fontSize: 11,
  padding: 4,
  boxSizing: 'border-box',
}
const keyStyle: CSSProperties = { color: '#64748b', marginRight: 6 }
const rowStyle: CSSProperties = { display: 'flex', gap: 4, alignItems: 'baseline', wordBreak: 'break-all' }
const tagStyle: CSSProperties = {
  display: 'inline-block',
  padding: '0 6px',
  borderRadius: 4,
  background: '#fff4e5',
  color: '#b45309',
  fontSize: 11,
  marginBottom: 6,
}

export function SampleCard({ id, baseUrl = '/fixture' }: SampleCardProps) {
  const [status, setStatus] = useState<Status>('idle')
  const [manifest, setManifest] = useState<Manifest>({})
  const [sample, setSample] = useState<Sample | null>(null)
  const [message, setMessage] = useState('')
  const [imageFailed, setImageFailed] = useState(false)

  const base = normalize(baseUrl)

  useEffect(() => {
    let alive = true
    // 换 ID / 换数据集：先清掉旧卡片与旧图
    setSample(null)
    setImageFailed(false)
    setMessage('')
    if (!id) {
      setStatus('idle')
      return
    }
    setStatus('loading')
    loadData(base)
      .then(({ manifest: m, samples }) => {
        if (!alive) return
        const hit = samples.find((s) => s.id === id) ?? null
        setManifest(m)
        setSample(hit)
        if (!hit) setMessage(`样本表中没有 ${id}`)
        setStatus(hit ? 'ready' : 'error')
      })
      .catch((err: unknown) => {
        if (!alive) return
        setMessage(err instanceof Error ? err.message : String(err))
        setStatus('error')
      })
    return () => {
      alive = false
    }
  }, [id, base])

  if (!id) {
    return <div style={{ ...boxStyle, color: '#64748b' }}>未选择样本：点击散点或近邻查看原图</div>
  }
  if (status === 'loading') {
    return <div style={{ ...boxStyle, color: '#64748b' }}>正在读取样本 {id} …</div>
  }
  if (status === 'error' || !sample) {
    return <div style={{ ...boxStyle, color: '#b91c1c' }}>{message || `无法读取样本 ${id}`}</div>
  }

  const dataset = manifest.dataset
  const synthetic = manifest.synthetic === true
  const isImageSet = (dataset === 'fashion' || dataset === 'mnist') && !synthetic
  const isPbmc = dataset === 'pbmc'
  const imageSrc = imageUrl(base, sample.id)

  return (
    <div style={boxStyle} className="sample-card" data-sample-id={sample.id}>
      {synthetic && <div style={tagStyle}>模拟联调 · 无原图</div>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        {isImageSet ? (
          imageFailed ? (
            <div style={placeholderStyle}>缺少原图</div>
          ) : (
            <img
              key={`${base}/${sample.id}`}
              src={imageSrc}
              alt={`样本 ${sample.id} 原图`}
              style={imageStyle}
              onError={() => setImageFailed(true)}
            />
          )
        ) : (
          <div style={placeholderStyle}>{synthetic ? '模拟样本' : '无图像'}</div>
        )}
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={rowStyle}>
            <span style={keyStyle}>{isPbmc ? '条码' : '编号'}</span>
            <span>{isPbmc ? sample.source_id : sample.id}</span>
          </div>
          <div style={rowStyle}>
            <span style={keyStyle}>{isPbmc ? '参考注释' : '类别'}</span>
            <span>{sample.label}</span>
          </div>
          {!isPbmc && (
            <div style={rowStyle}>
              <span style={keyStyle}>原始索引</span>
              <span>{sample.source_id}</span>
            </div>
          )}
          {!isPbmc && synthetic && (
            <div style={rowStyle}>
              <span style={keyStyle}>行号</span>
              <span>{sample.row}</span>
            </div>
          )}
          {isPbmc && (
            <div style={rowStyle}>
              <span style={keyStyle}>样本 ID</span>
              <span>{sample.id}</span>
            </div>
          )}
        </div>
      </div>
      {isImageSet && imageFailed && (
        <div style={{ color: '#b91c1c', marginTop: 6 }}>原图缺失：{imageSrc}</div>
      )}
    </div>
  )
}

export default SampleCard
