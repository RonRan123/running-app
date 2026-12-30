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
  /** Approximate 95% confidence interval for the slope (±Infinity when there are too few runs to bound it). */
  slopeLow: number
  slopeHigh: number
  /** Fitted y at a timestamp (ms). */
  at: (ts: number) => number
}

/**
 * Sen's 95% interval: the pairwise slopes ranked either side of the median,
 * as far out as Kendall's variance for n points says chance alone could reach.
 */
function slopeInterval(slopes: number[], n: number): [number, number] {
  const sorted = [...slopes].sort((a, b) => a - b)
  const reach = 1.96 * Math.sqrt((n * (n - 1) * (2 * n + 5)) / 18)
  const lowRank = Math.floor((sorted.length - reach) / 2) // 1-based
  if (lowRank < 1) return [-Infinity, Infinity]
  return [sorted[lowRank - 1], sorted[sorted.length - lowRank]]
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
  const [slopeLow, slopeHigh] = slopeInterval(slopes, days.length)
  const intercept = median(days.map((d, i) => ys[i] - slopePerDay * d))
  return { slopePerDay, slopeLow, slopeHigh, at: t => intercept + slopePerDay * (t / DAY_MS) }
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

/** Aerobic fitness moves over weeks, so a shorter span only shows run-to-run noise. */
export const MIN_SPAN_WEEKS = 6

/** Days between the first and last timestamp (ms). */
export function spanDays(ts: number[]): number {
  if (ts.length === 0) return 0
  return (ts.reduce((a, b) => Math.max(a, b)) - ts.reduce((a, b) => Math.min(a, b))) / DAY_MS
}

/**
 * How much a fitted trend can be trusted:
 *   insufficient  too few runs, or too short a span, to say anything
 *   unclear       enough data, but the slope could be zero or either sign
 *   clear         the 95% interval for the slope excludes zero
 */
export type TrendStatus = 'insufficient' | 'unclear' | 'clear'

export function trendStatus(ts: number[], fit: TrendFit | null): TrendStatus {
  if (!fit || ts.length < MIN_RUNS_FOR_SLOPE || spanDays(ts) < MIN_SPAN_WEEKS * 7) return 'insufficient'
  return fit.slopeLow > 0 || fit.slopeHigh < 0 ? 'clear' : 'unclear'
}
