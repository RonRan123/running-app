// Server side of the heatmap: turns a run's raw stream (or, without one, its
// GPS track) into a short list of points the browser can grid. Pure functions,
// no Prisma, so they can be tested directly.

/** [lng, lat, speed m/s | null, heart rate bpm | null] */
export type HeatPoint = [number, number, number | null, number | null]

export interface HeatRun {
  id: string
  date: string
  /** The run's median moving speed (m/s); null without a velocity stream. */
  v: number | null
  /** The run's median heart rate (lag-shifted); null without HR. */
  hr: number | null
  pts: HeatPoint[]
}

/** Trimmed off both ends of every run, so no track leads to a front door. */
export const CLIP_M = 200
/** One output point per this many meters. */
export const STEP_M = 20
/** Heart rate trails effort; the HR that belongs to a spot comes this much later. */
export const HR_LAG_S = 25
/** Slower than this counts as stopped (lights, water) and is dropped. */
export const MIN_MOVING_MS = 1
/** Faster than this is a GPS glitch. */
const MAX_SPEED_MS = 8

type Num = number | null | undefined

export interface StreamInput {
  time: Num[]
  latitude: Num[]
  longitude: Num[]
  velocity?: Num[] | null
  heartrate?: Num[] | null
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180
  const dLat = (lat2 - lat1) * r
  const dLng = (lng2 - lng1) * r
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2
  return 6371000 * 2 * Math.asin(Math.sqrt(a))
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

const isNum = (x: Num): x is number => typeof x === 'number' && Number.isFinite(x)
const round5 = (x: number) => Math.round(x * 1e5) / 1e5

/** Cumulative meters along valid GPS samples; null where GPS dropped out. */
function cumulative(lat: Num[], lng: Num[]) {
  const out: (number | null)[] = new Array(lat.length).fill(null)
  let d = 0
  let prev = -1
  for (let i = 0; i < lat.length; i++) {
    const a = lat[i], b = lng[i]
    if (!isNum(a) || !isNum(b)) continue
    if (prev >= 0) d += haversineM(lat[prev] as number, lng[prev] as number, a, b)
    out[i] = d
    prev = i
  }
  return { cum: out, total: d }
}

interface Bucket { start: number; lat: number[]; lng: number[]; v: number[]; hr: number[] }

function flush(b: Bucket, pts: HeatPoint[]) {
  const k = Math.floor(b.lat.length / 2)
  const v = median(b.v)
  pts.push([round5(b.lng[k]), round5(b.lat[k]), v == null ? null : Math.round(v * 100) / 100, median(b.hr)])
}

/**
 * Thin a run's stream to one point every ~STEP_M meters, with the run's own
 * median speed and heart rate for "relative" comparisons. Drops the first
 * and last CLIP_M, stopped samples and GPS dropouts. Null if too little is left.
 */
export function thinStream(s: StreamInput): Omit<HeatRun, 'id' | 'date'> | null {
  const { time, latitude: lat, longitude: lng } = s
  const vel = Array.isArray(s.velocity) ? s.velocity : null
  const hrs = Array.isArray(s.heartrate) ? s.heartrate : null
  const n = Math.min(time.length, lat.length, lng.length)
  const { cum, total } = cumulative(lat.slice(0, n), lng.slice(0, n))
  if (total < 2 * CLIP_M + STEP_M) return null

  let j = 0
  const hrAt = (i: number): number | null => {
    const t = time[i]
    if (!hrs || !isNum(t)) return null
    const target = t + HR_LAG_S
    while (j < n - 1 && (!isNum(time[j]) || (time[j] as number) < target)) j++
    return isNum(hrs[j]) && (hrs[j] as number) > 0 ? (hrs[j] as number) : null
  }

  const speeds: number[] = []
  const heart: number[] = []
  const pts: HeatPoint[] = []
  let bucket: Bucket | null = null
  for (let i = 0; i < n; i++) {
    const d = cum[i]
    if (d == null || d < CLIP_M || d > total - CLIP_M) continue
    let v: number | null = null
    if (vel) {
      const raw = vel[i]
      if (!isNum(raw) || raw < MIN_MOVING_MS || raw > MAX_SPEED_MS) continue
      v = raw
      speeds.push(v)
    }
    const h = hrAt(i)
    if (h != null) heart.push(h)
    bucket ??= { start: d, lat: [], lng: [], v: [], hr: [] }
    bucket.lat.push(lat[i] as number)
    bucket.lng.push(lng[i] as number)
    if (v != null) bucket.v.push(v)
    if (h != null) bucket.hr.push(h)
    if (d - bucket.start >= STEP_M) {
      flush(bucket, pts)
      bucket = null
    }
  }
  if (bucket) flush(bucket, pts)
  if (pts.length < 2) return null
  return { v: median(speeds), hr: median(heart), pts }
}

/** Same thinning and clipping for a run with only a GPS track (no timing). */
export function thinCoordinates(coords: { lat: number; lng: number }[]): HeatPoint[] | null {
  const valid = coords.filter(p => isNum(p?.lat) && isNum(p?.lng))
  if (valid.length < 2) return null
  const s = thinStream({
    time: valid.map((_, i) => i),
    latitude: valid.map(p => p.lat),
    longitude: valid.map(p => p.lng),
  })
  return s?.pts ?? null
}
