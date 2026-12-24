import { describe, expect, it } from 'vitest'
import { computeSplits, splitEfficiency, type RunStreams } from '@/lib/runAnalysis'

/** Steady running at `speed` m/s, one sample a second. */
function steady(seconds: number, speed: number, hr: number | null): RunStreams {
  const time = Array.from({ length: seconds + 1 }, (_, i) => i)
  return {
    time,
    heartrate: hr === null ? null : time.map(() => hr),
    velocity: time.map(() => speed),
    altitude: null,
    cadence: null,
    distance: time.map(t => t * speed),
  }
}

describe('splitEfficiency', () => {
  it('is meters per minute per bpm for each split', () => {
    const splits = computeSplits(steady(1000, 2.5, 150), 1000)
    expect(splits).toHaveLength(3) // two full kilometers and a half
    for (const s of splits) expect(splitEfficiency(s)).toBeCloseTo(1) // 150 m/min ÷ 150 bpm
  })

  it('is null without heart rate', () => {
    const [split] = computeSplits(steady(400, 2.5, null), 1000)
    expect(splitEfficiency(split)).toBeNull()
  })
})
