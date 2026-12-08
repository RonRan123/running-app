'use client'

import { useEffect, useState } from 'react'

/** Which overlays a trend chart draws on top of its dots. */
export interface TrendLayers {
  connect: boolean
  trend: boolean
  rolling: boolean
}

const DEFAULT_LAYERS: TrendLayers = { connect: false, trend: true, rolling: false }

/** Per-chart toggle state, remembered in this browser. */
export function useTrendLayers(chartKey: string) {
  const storageKey = `chart-layers:${chartKey}`
  const [layers, setLayers] = useState<TrendLayers>(DEFAULT_LAYERS)

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      if (stored && typeof stored === 'object') setLayers({ ...DEFAULT_LAYERS, ...stored })
    } catch {
      // Ignore a corrupt value; defaults stand.
    }
  }, [storageKey])

  function toggle(key: keyof TrendLayers) {
    setLayers(prev => {
      const next = { ...prev, [key]: !prev[key] }
      localStorage.setItem(storageKey, JSON.stringify(next))
      return next
    })
  }

  return { layers, toggle }
}

const OPTIONS: { key: keyof TrendLayers; label: string }[] = [
  { key: 'connect', label: 'Connect runs' },
  { key: 'trend', label: 'Trend line' },
  { key: 'rolling', label: 'Rolling median' },
]

/** Swatch drawn next to each checkbox so it doubles as the legend. */
function Swatch({ kind, color, strong }: { kind: keyof TrendLayers; color: string; strong: string }) {
  if (kind === 'connect') {
    return <span className="inline-block h-0.5 w-4 rounded" style={{ background: color, opacity: 0.6 }} />
  }
  return (
    <span
      className="inline-block w-4"
      style={{ borderTop: `2px ${kind === 'rolling' ? 'dashed' : 'solid'} ${strong}` }}
    />
  )
}

export function TrendToggles({
  layers,
  onToggle,
  color,
  strong,
  summary,
}: {
  layers: TrendLayers
  onToggle: (key: keyof TrendLayers) => void
  /** Dot / connecting-line colour. */
  color: string
  /** Darker shade used for the trend and rolling-median lines. */
  strong: string
  /** Optional one-line reading of the trend, e.g. "9 s/mi faster per month". */
  summary?: React.ReactNode
}) {
  return (
    <div className="-mt-2 mb-3 space-y-1.5">
      <div className="flex flex-wrap gap-1.5">
        {OPTIONS.map(({ key, label }) => (
          <label
            key={key}
            className={`inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
              layers[key]
                ? 'border-zinc-300 bg-zinc-50 text-zinc-800'
                : 'border-zinc-200 text-zinc-400 hover:text-zinc-600'
            }`}
          >
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={() => onToggle(key)}
              className="h-3 w-3 accent-zinc-800"
            />
            <Swatch kind={key} color={color} strong={strong} />
            {label}
          </label>
        ))}
      </div>
      {layers.trend && summary && <p className="text-xs text-zinc-600">{summary}</p>}
    </div>
  )
}
