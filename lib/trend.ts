/**
 * Trend helpers for analysis charts.
 *
 * Theil–Sen: the slope is the median of the slopes between every pair of
 * points, so a few odd runs (a hot day, a bad night's sleep) can't tilt it the
 * way they tilt a least-squares fit. x is a timestamp, so uneven gaps between
 * runs are weighted by real time, not by run count.
 */

export const DAY_MS = 24 * 60 * 60 * 1000

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

export interface TrendFit {
  /** Change in y per day. */
  slopePerDay: number
  /** Fitted y at a timestamp (ms). */
  at: (ts: number) => number
}

/** Theil–Sen fit of ys against timestamps (ms). Null with fewer than 2 distinct dates. */
export function theilSen(ts: number[], ys: number[]): TrendFit | null {
  if (ts.length !== ys.length) throw new Error('theilSen: ts and ys differ in length')
  const days = ts.map(t => t / DAY_MS)
  const slopes: number[] = []
  for (let i = 0; i < days.length; i++) {
    for (let j = i + 1; j < days.length; j++) {
      const dx = days[j] - days[i]
      if (dx !== 0) slopes.push((ys[j] - ys[i]) / dx)
    }
  }
  if (slopes.length === 0) return null
  const slopePerDay = median(slopes)
  const intercept = median(days.map((d, i) => ys[i] - slopePerDay * d))
  return { slopePerDay, at: t => intercept + slopePerDay * (t / DAY_MS) }
}

/**
 * Centered rolling median over `window` neighbouring runs (by run order).
 * The window shrinks at the ends rather than leaving gaps.
 */
export function rollingMedian(ys: number[], window = 5): number[] {
  const half = Math.floor(window / 2)
  return ys.map((_, i) =>
    median(ys.slice(Math.max(0, i - half), Math.min(ys.length, i + half + 1))),
  )
}

/** Below this many runs the slope is too shaky to quote as a number. */
export const MIN_RUNS_FOR_SLOPE = 5
