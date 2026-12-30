// Limits on what a human can run. GPS and import glitches (distance that
// jumps kilometers in a second, or drops to zero and back) and typos ("1:45"
// for a half) must never become a record, a hard effort or a goal.

/** Fastest believable time for a distance: just under the world records from 1K to the marathon. */
export function minPlausibleSeconds(km: number) {
  return 131 * Math.pow(km, 1.06)
}

/** Slowest believable time: 20 min/km, slower than a stroll. */
export function maxPlausibleSeconds(km: number) {
  return km * 20 * 60
}

export function isPlausibleTime(seconds: number, km: number) {
  return km > 0 && seconds >= minPlausibleSeconds(km) && seconds <= maxPlausibleSeconds(km)
}

// Faster than a world-class sprint, plus slack for ordinary GPS jitter.
const MAX_STEP_MS = 12
const STEP_SLACK_M = 20

const cache = new WeakMap<number[], { time: number[]; clean: number[] }>()

/**
 * Cumulative distance with impossible steps removed. A step backwards, or
 * one no runner could cover in the time, adds nothing; the rest of the run is
 * kept. Returned from a cache, so treat the result as read-only.
 */
export function cleanDistance(time: number[], distance: number[]): number[] {
  const hit = cache.get(distance)
  if (hit && hit.time === time) return hit.clean
  const clean: number[] = []
  let total = 0
  for (let i = 0; i < distance.length; i++) {
    if (i > 0) {
      const step = distance[i] - distance[i - 1]
      const dt = Math.max(0, time[i] - time[i - 1])
      if (step > 0 && step <= dt * MAX_STEP_MS + STEP_SLACK_M) total += step
    }
    clean.push(total)
  }
  cache.set(distance, { time, clean })
  return clean
}
