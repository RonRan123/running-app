import { describe, expect, it } from 'vitest'
import { EXCLUDED_ACTIVITY_IDS } from '@/lib/analysis'
import { bestEfforts, type EffortActivity } from '@/lib/records'

const run = (id: string, duration: number): EffortActivity => ({
  id,
  name: id,
  date: '2026-05-09T12:00:00.000Z',
  distance: 5,
  duration,
  streams: null,
})

describe('bestEfforts', () => {
  it('ignores runs with known-bad data in records and history', () => {
    const [badId] = EXCLUDED_ACTIVITY_IDS
    const records = bestEfforts([run('good', 1500), run(badId, 536)])
    expect(records.map(r => r.target.label)).toEqual(['1K', '1 Mile', '5K'])
    for (const r of records) {
      expect(r.best.activityId).toBe('good')
      expect(r.history.map(e => e.activityId)).toEqual(['good'])
    }
  })
})

describe('glitches', () => {
  // 30 min at 3 m/s, so a true mile is about 536 s.
  const time = Array.from({ length: 1801 }, (_, i) => i)
  const mile = (distance: number[]) =>
    bestEfforts([{ ...run('r', 1800), streams: { time, distance } }]).find(r => r.target.label === '1 Mile')!.best.seconds

  it('ignores distance that jumps, spikes or drops to zero', () => {
    const d = time.map(t => t * 3)
    expect(mile(d)).toBeCloseTo(537, -1)
    expect(mile(d.map((x, i) => (i > 900 ? x + 2000 : x)))).toBeCloseTo(537, -1)
    expect(mile(d.map((x, i) => (i === 900 ? 9000 : x)))).toBeCloseTo(537, -1)
    expect(mile(d.map((x, i) => (i === 900 ? 0 : x)))).toBeCloseTo(537, -1)
  })

  it('drops whole-run averages no human could run', () => {
    expect(bestEfforts([run('r', 300)])).toEqual([])
  })
})
