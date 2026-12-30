import { isPlausibleTime } from '@/lib/plausible'

// Race-goal input, shared by the form and the API. Client-safe.

/**
 * Goal time in seconds from "h:mm:ss", "mm:ss" or "h:mm". Two parts are
 * ambiguous, so the distance decides: "1:45" for a half marathon can't be
 * 1 min 45 s, so it is 1 h 45 min; "25:00" for a 5K is 25 minutes.
 * Null when it can't be read as a believable time for the distance.
 */
export function parseGoalTime(value: string, km: number): number | null {
  const text = value.trim()
  if (!/^\d+(:\d{1,2}){1,2}$/.test(text)) return null
  const parts = text.split(':').map(Number)
  if (parts.slice(1).some(p => p >= 60)) return null
  const options =
    parts.length === 3
      ? [parts[0] * 3600 + parts[1] * 60 + parts[2]]
      : [parts[0] * 60 + parts[1], parts[0] * 3600 + parts[1] * 60]
  return options.find(s => isPlausibleTime(s, km)) ?? null
}

export interface GoalInput {
  name: string
  date: Date
  distance: number // km
  goalTime: number // seconds
}

/** Validate a goal request body. */
export function goalFromBody(body: unknown): { goal: GoalInput } | { error: string } {
  const b = (body ?? {}) as Record<string, unknown>
  const name = typeof b.name === 'string' ? b.name.trim() : ''
  const date = typeof b.date === 'string' && b.date ? new Date(b.date) : null
  const distance = Number(b.distance)
  const goalTime = Number(b.goalTime)

  if (!name) return { error: 'Race name is required' }
  if (!date || isNaN(date.getTime())) return { error: 'A valid race date is required' }
  if (!(distance > 0) || !Number.isFinite(distance)) return { error: 'Distance must be greater than 0' }
  if (!Number.isInteger(goalTime) || goalTime <= 0) {
    return { error: 'Goal time must be a positive number of seconds' }
  }
  if (!isPlausibleTime(goalTime, distance)) return { error: 'That goal time isn’t realistic for the distance' }
  return { goal: { name, date, distance, goalTime } }
}
