import { describe, expect, it } from 'vitest'
import { DAY_MS, rollingMedian, theilSen, trendStatus } from '@/lib/trend'

const day = (n: number) => n * DAY_MS

describe('theilSen', () => {
  it('recovers an exact line', () => {
    const ts = [0, 1, 2, 5, 9].map(day)
    const fit = theilSen(ts, ts.map(t => 3 + 0.5 * (t / DAY_MS)))!
    expect(fit.slopePerDay).toBeCloseTo(0.5)
    expect(fit.at(day(10))).toBeCloseTo(8)
  })

  it('ignores a single outlier that flips least squares', () => {
    // Steady improvement with one bad day (the example from the explanation).
    const ts = [0, 10, 20, 30].map(day)
    const fit = theilSen(ts, [13.0, 12.8, 14.5, 12.4])!
    expect(fit.slopePerDay).toBeCloseTo(-0.02)
  })

  it('weights by time, not run count', () => {
    const ts = [0, 1, 2, 30].map(day)
    const fit = theilSen(ts, [0, 1, 2, 30])!
    expect(fit.slopePerDay).toBeCloseTo(1)
  })

  it('returns null when every run is on the same date', () => {
    expect(theilSen([day(1), day(1)], [1, 2])).toBeNull()
    expect(theilSen([], [])).toBeNull()
  })
})

describe('trendStatus', () => {
  const status = (days: number[], ys: number[]) => {
    const ts = days.map(day)
    return trendStatus(ts, theilSen(ts, ys))
  }
  const weekly = [0, 7, 14, 21, 28, 35, 42]

  it('needs six weeks of data, however steady the slope', () => {
    expect(status([0, 7, 14, 21, 28, 35, 41], [1, 2, 3, 4, 5, 6, 7])).toBe('insufficient')
    expect(status(weekly, [1, 2, 3, 4, 5, 6, 7])).toBe('clear')
  })

  it('needs enough runs', () => {
    expect(status([0, 20, 40, 60], [1, 2, 3, 4])).toBe('insufficient')
    expect(status([], [])).toBe('insufficient')
  })

  it('is clear for a steady fall too', () => {
    expect(status(weekly, [7, 6, 5, 4, 3, 2, 1])).toBe('clear')
  })

  it('is unclear when scatter swamps the slope', () => {
    // Shape of a real chart that used to read "−7.3% per month".
    expect(status([0, 9, 17, 25, 31, 58], [0.855, 0.932, 0.893, 0.802, 0.865, 0.878])).toBe('unclear')
  })

  it('is unclear for identical values', () => {
    expect(status(weekly, [1, 1, 1, 1, 1, 1, 1])).toBe('unclear')
  })
})

describe('rollingMedian', () => {
  it('smooths a spike', () => {
    expect(rollingMedian([1, 1, 9, 1, 1], 5)).toEqual([1, 1, 1, 1, 1])
  })

  it('shrinks the window at the ends', () => {
    expect(rollingMedian([1, 2, 3, 4, 5], 3)).toEqual([1.5, 2, 3, 4, 4.5])
  })
})
