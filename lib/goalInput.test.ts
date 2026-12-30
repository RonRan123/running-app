import { describe, expect, it } from 'vitest'
import { goalFromBody, parseGoalTime } from '@/lib/goalInput'
import { minPlausibleSeconds } from '@/lib/plausible'

const HALF = 21.0975

describe('parseGoalTime', () => {
  it.each([
    ['2:00', HALF, 7200],
    ['1:45', HALF, 6300],
    ['2:00:00', HALF, 7200],
    ['90:00', HALF, 5400],
    ['25:00', 5, 1500],
    ['45:00', 10, 2700],
    ['3:30', 42.195, 12600],
  ])('reads %s over %d km', (text, km, seconds) => {
    expect(parseGoalTime(text, km)).toBe(seconds)
  })

  it.each(['0:02:00', '45:00', '2', '', '2:75:00', 'abc', '-1:00'])('rejects %s for a half', text => {
    expect(parseGoalTime(text, HALF)).toBeNull()
  })
})

describe('goalFromBody', () => {
  const body = { name: 'NYC Half', date: '2027-03-21', distance: HALF, goalTime: 7200 }
  it('accepts a real goal and rejects an impossible time', () => {
    expect(goalFromBody(body)).toHaveProperty('goal')
    expect(goalFromBody({ ...body, goalTime: 105 })).toHaveProperty('error')
    expect(goalFromBody(null)).toHaveProperty('error')
  })
})

it('allows every world record', () => {
  for (const [km, s] of [[1, 131.96], [1.609344, 223.13], [5, 755.36], [10, 1571], [HALF, 3400], [42.195, 7235]]) {
    expect(minPlausibleSeconds(km)).toBeLessThan(s)
  }
})
