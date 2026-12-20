// Browser side of the heatmap: groups the visible runs' points into ~30 m
// cells and colors each stretch of track by its cell. Every run passing
// through a cell gets the same color there, so overlapping tracks agree
// instead of the last-drawn run winning.

import { haversineM, median, type HeatRun } from '@/lib/heatmap/samples'

export type Layer = 'freq' | 'pace' | 'hr'
export type Mode = 'rel' | 'abs'

export const CELL_M = 30
/** Pace and heart rate need this many runs through a cell before it gets a color. */
export const MIN_RUNS = 3
/** Consecutive points farther apart than this (a GPS jump or pause) aren't joined. */
const MAX_GAP_M = 60

export interface CellStats {
  /** Distinct runs through the cell. */
  n: number
  /** Median over runs of (pace here ÷ that run's median pace − 1); > 0 = slower than usual. */
  relPace: number | null
  /** Median seconds per km. */
  absPace: number | null
  /** Median over runs of (HR here ÷ that run's median HR − 1). */
  relHr: number | null
  absHr: number | null
}

export function cellKey(lng: number, lat: number) {
  const y = Math.floor((lat * 111320) / CELL_M)
  const x = Math.floor((lng * 111320 * Math.cos((lat * Math.PI) / 180)) / CELL_M)
  return `${x}:${y}`
}

export function percentile(values: number[], q: number): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor((s.length - 1) * q)]
}

/**
 * Per cell: each run's median speed and HR there, then the median across
 * runs, so one run that lingered (many points) counts once.
 */
export function aggregateCells(runs: HeatRun[]): Map<string, CellStats> {
  const cells = new Map<string, Map<string, { v: number[]; hr: number[]; run: HeatRun }>>()
  for (const run of runs) {
    for (const [lng, lat, v, hr] of run.pts) {
      const key = cellKey(lng, lat)
      let byRun = cells.get(key)
      if (!byRun) cells.set(key, (byRun = new Map()))
      let entry = byRun.get(run.id)
      if (!entry) byRun.set(run.id, (entry = { v: [], hr: [], run }))
      if (v != null) entry.v.push(v)
      if (hr != null) entry.hr.push(hr)
    }
  }

  const out = new Map<string, CellStats>()
  for (const [key, byRun] of cells) {
    const relPace: number[] = [], absPace: number[] = [], relHr: number[] = [], absHr: number[] = []
    for (const { v, hr, run } of byRun.values()) {
      const speed = median(v)
      if (speed) {
        absPace.push(1000 / speed)
        if (run.v) relPace.push(run.v / speed - 1)
      }
      const h = median(hr)
      if (h) {
        absHr.push(h)
        if (run.hr) relHr.push(h / run.hr - 1)
      }
    }
    out.set(key, {
      n: byRun.size,
      relPace: median(relPace),
      absPace: median(absPace),
      relHr: median(relHr),
      absHr: median(absHr),
    })
  }
  return out
}

/** The value a layer colors by, oriented so higher = brighter. Null = no data. */
export function metric(cell: CellStats, layer: Layer, mode: Mode): number | null {
  if (layer === 'freq') return cell.n
  if (layer === 'pace') {
    const p = mode === 'rel' ? cell.relPace : cell.absPace
    return p == null ? null : -p // faster (smaller pace) is brighter
  }
  return mode === 'rel' ? cell.relHr : cell.absHr
}

export interface Scale { lo: number; hi: number }

/**
 * Color range for the cells given. Pace and HR use the 5th–95th percentile
 * of cells with enough runs, so one sprint or stop doesn't wash out the rest.
 */
export function colorScale(cells: Iterable<CellStats>, layer: Layer, mode: Mode): Scale | null {
  const values: number[] = []
  for (const c of cells) {
    const m = metric(c, layer, mode)
    if (m != null && (layer === 'freq' || c.n >= MIN_RUNS)) values.push(m)
  }
  if (values.length === 0) return null
  if (layer === 'freq') return { lo: 1, hi: Math.max(2, ...values) }
  const lo = percentile(values, 0.05)!
  const hi = percentile(values, 0.95)!
  return hi > lo ? { lo, hi } : { lo: lo - 1e-6, hi: hi + 1e-6 }
}

/** 0–1 position on the color ramp, or -1 for "too few runs / no data" (drawn grey). */
export function rampPosition(cell: CellStats, layer: Layer, mode: Mode, scale: Scale | null): number {
  const m = metric(cell, layer, mode)
  if (m == null || !scale) return -1
  if (layer === 'freq') return Math.min(1, Math.log(cell.n) / Math.log(scale.hi))
  if (cell.n < MIN_RUNS) return -1
  return Math.max(0, Math.min(1, (m - scale.lo) / (scale.hi - scale.lo)))
}

interface LineFeature {
  type: 'Feature'
  properties: { t: number; key: string }
  geometry: { type: 'LineString'; coordinates: [number, number][] }
}

/**
 * One line per stretch of a run inside one cell, carrying that cell's ramp
 * position. Stretches share their boundary point so the track stays joined.
 */
export function cellLines(
  runs: HeatRun[],
  cells: Map<string, CellStats>,
  layer: Layer,
  mode: Mode,
  scale: Scale | null,
) {
  const features: LineFeature[] = []
  for (const run of runs) {
    let current: LineFeature | null = null
    for (let i = 0; i < run.pts.length; i++) {
      const [lng, lat] = run.pts[i]
      const prev = run.pts[i - 1]
      const gap = prev ? haversineM(prev[1], prev[0], lat, lng) > MAX_GAP_M : true
      const key = cellKey(lng, lat)
      if (current && !gap) current.geometry.coordinates.push([lng, lat])
      if (gap || !current || current.properties.key !== key) {
        if (current && current.geometry.coordinates.length > 1) features.push(current)
        const cell = cells.get(key)
        current = cell
          ? {
              type: 'Feature',
              properties: { t: rampPosition(cell, layer, mode, scale), key },
              geometry: { type: 'LineString', coordinates: [[lng, lat]] },
            }
          : null
      }
    }
    if (current && current.geometry.coordinates.length > 1) features.push(current)
  }
  return { type: 'FeatureCollection' as const, features }
}
