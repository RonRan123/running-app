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
