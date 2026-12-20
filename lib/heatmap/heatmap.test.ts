import { describe, expect, it } from 'vitest'
import { CLIP_M, HR_LAG_S, haversineM, thinCoordinates, thinStream, type HeatRun } from '@/lib/heatmap/samples'
import { aggregateCells, cellKey, cellLines, colorScale, MIN_RUNS, rampPosition } from '@/lib/heatmap/grid'

// A straight run heading north from (lat 40.78, lng -73.96), one sample per
// second at `speed` m/s. 1 m of latitude ≈ 1 / 111_195 degrees.
const DEG_PER_M = 1 / 111195
function straightRun(seconds: number, speed = 3, hr = (t: number) => 150 + 0 * t) {
  const time = Array.from({ length: seconds }, (_, t) => t)
  return {
    time,
    latitude: time.map(t => 40.78 + t * speed * DEG_PER_M),
    longitude: time.map(() => -73.96),
    velocity: time.map(() => speed),
    heartrate: time.map(hr),
  }
}

describe('thinStream', () => {
  it('trims the first and last CLIP_M meters', () => {
    const s = straightRun(400) // 1200 m
    const out = thinStream(s)!
    const start = { lat: s.latitude[0], lng: s.longitude[0] }
    const end = { lat: s.latitude[399], lng: s.longitude[399] }
    for (const [lng, lat] of out.pts) {
      expect(haversineM(start.lat, start.lng, lat, lng)).toBeGreaterThanOrEqual(CLIP_M - 1)
      expect(haversineM(end.lat, end.lng, lat, lng)).toBeGreaterThanOrEqual(CLIP_M - 1)
    }
  })

  it('keeps about one point every 20 m', () => {
    const out = thinStream(straightRun(400))! // 800 m left after trimming
    expect(out.pts.length).toBeGreaterThan(30)
    expect(out.pts.length).toBeLessThan(45)
  })

  it('drops stopped samples', () => {
    const s = straightRun(400)
    for (let t = 150; t < 250; t++) s.velocity[t] = 0.2
    const out = thinStream(s)!
    expect(out.pts.every(p => p[2]! >= 1)).toBe(true)
    expect(out.v).toBe(3)
  })

  it('takes heart rate from HR_LAG_S later', () => {
    const out = thinStream(straightRun(400, 3, t => 100 + t))!
    // The first kept point is ~CLIP_M in (≈ 67 s at 3 m/s); its HR should be ~25 s later.
    const first = out.pts[0][3]!
    expect(first - 100).toBeGreaterThan(67 + HR_LAG_S - 5)
  })

  it('skips GPS dropouts and works without HR or velocity', () => {
    const s = straightRun(400)
    const lat: (number | null)[] = [...s.latitude]
    for (let t = 100; t < 110; t++) lat[t] = null
    const out = thinStream({ time: s.time, latitude: lat, longitude: s.longitude })!
    expect(out.v).toBeNull()
    expect(out.hr).toBeNull()
    expect(out.pts.length).toBeGreaterThan(30)
  })

  it('returns null for a run too short to survive trimming', () => {
    expect(thinStream(straightRun(100))).toBeNull() // 300 m
  })
})

describe('thinCoordinates', () => {
  it('trims a plain GPS track the same way', () => {
    const s = straightRun(400)
    const pts = thinCoordinates(s.latitude.map((lat, i) => ({ lat, lng: s.longitude[i] })))!
    expect(haversineM(s.latitude[0], s.longitude[0], pts[0][1], pts[0][0])).toBeGreaterThanOrEqual(CLIP_M - 1)
    expect(pts.every(p => p[2] == null && p[3] == null)).toBe(true)
  })
})

/** A run with one point per cell along the same short street. */
function runAt(id: string, speed: number, runSpeed: number, hr: number, runHr: number): HeatRun {
  const pts = Array.from({ length: 5 }, (_, i) => [-73.96, 40.78 + i * 30 * DEG_PER_M, speed, hr] as HeatRun['pts'][0])
  return { id, date: '2026-01-01', v: runSpeed, hr: runHr, pts }
}

describe('aggregateCells', () => {
  it('counts distinct runs, not points', () => {
    const run = runAt('a', 3, 3, 150, 150)
    run.pts.push(run.pts[0], run.pts[0], run.pts[0])
    const cells = aggregateCells([run])
    expect(cells.get(cellKey(run.pts[0][0], run.pts[0][1]))!.n).toBe(1)
  })

  it('compares each run with its own usual pace and HR', () => {
    // Both runs are 10% slower and 10% higher HR here than their own medians,
    // despite very different paces.
    const easy = runAt('easy', 2.5, 2.75, 165, 150)
    const fast = runAt('fast', 4, 4.4, 176, 160)
    const c = aggregateCells([easy, fast]).get(cellKey(easy.pts[0][0], easy.pts[0][1]))!
    expect(c.n).toBe(2)
    expect(c.relPace).toBeCloseTo(0.1)
    expect(c.relHr).toBeCloseTo(0.1)
    expect(c.absPace).toBeGreaterThan(200)
  })
})

describe('colors', () => {
  const runs = ['a', 'b', 'c'].map(id => runAt(id, 3, 3, 150, 150))
  runs.push(runAt('slow', 2, 3, 150, 150))
  const cells = aggregateCells(runs)

  it('greys pace cells with fewer than MIN_RUNS runs', () => {
    const lonely = aggregateCells([runAt('x', 3, 3, 150, 150)])
    const scale = colorScale(cells.values(), 'pace', 'rel')
    for (const c of lonely.values()) {
      expect(c.n).toBeLessThan(MIN_RUNS)
      expect(rampPosition(c, 'pace', 'rel', scale)).toBe(-1)
    }
  })

  it('gives frequency a log ramp from 1 run up to the busiest cell', () => {
    const scale = colorScale(cells.values(), 'freq', 'rel')!
    expect(scale).toEqual({ lo: 1, hi: 4 })
    const c = cells.values().next().value!
    expect(rampPosition(c, 'freq', 'rel', scale)).toBe(1)
  })

  it('draws one line per cell stretch, sharing boundary points', () => {
    const fc = cellLines([runs[0]], cells, 'freq', 'rel', colorScale(cells.values(), 'freq', 'rel'))
    expect(fc.features.length).toBe(4)
    expect(fc.features[0].geometry.coordinates.at(-1)).toEqual(fc.features[1].geometry.coordinates[0])
  })
})
