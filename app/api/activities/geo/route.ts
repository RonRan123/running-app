import { requireSession } from '@/lib/guards'
import { findActivities } from '@/lib/activities'
import { Prisma } from '@prisma/client'
import { thinCoordinates, thinStream, type HeatRun } from '@/lib/heatmap/samples'

// Heatmap data: every run with GPS, thinned to a point every ~20 m with its
// speed and heart rate, and with the first and last 200 m cut off so no
// track leads to where a run started (this route is open to the demo).
export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error

  const activities = await findActivities(session, {
    where: { coordinates: { not: Prisma.AnyNull } },
    orderBy: { date: 'desc' },
    select: {
      id: true,
      date: true,
      coordinates: true,
      stream: { select: { time: true, latitude: true, longitude: true, velocity: true, heartrate: true } },
    },
  })

  const runs: HeatRun[] = []
  for (const a of activities) {
    const date = a.date.toISOString()
    const s = a.stream
    if (s && Array.isArray(s.time) && Array.isArray(s.latitude) && Array.isArray(s.longitude)) {
      const thinned = thinStream({
        time: s.time as number[],
        latitude: s.latitude as (number | null)[],
        longitude: s.longitude as (number | null)[],
        velocity: Array.isArray(s.velocity) ? (s.velocity as number[]) : null,
        heartrate: Array.isArray(s.heartrate) ? (s.heartrate as number[]) : null,
      })
      if (thinned) {
        runs.push({ id: a.id, date, ...thinned })
        continue
      }
    }
    if (!Array.isArray(a.coordinates)) continue
    const pts = thinCoordinates(a.coordinates as { lat: number; lng: number }[])
    if (pts) runs.push({ id: a.id, date, v: null, hr: null, pts })
  }

  return Response.json(runs)
}
