'use client'

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { format } from 'date-fns'
import { isZone2, zonesOn, type AnalysisActivity, type HrProfile } from '@/lib/analysis'
import { KM_PER_MILE, formatPace, type Unit } from '@/lib/units'
import { rollingMedian, theilSen, trendStatus } from '@/lib/trend'
import ChartCard, { ChartEmpty } from './ChartCard'
import { TrendSummary, TrendToggles, useTrendLayers } from './TrendLayers'

const COLOR = '#8b5cf6'
const STRONG = '#5b21b6'

interface Point {
  ts: number
  name: string
  paceKm: number // min/km
  pace: number // min per display unit
  hr: number
  trend?: number
  rolling?: number
}

export default function Zone2PaceTrend({
  activities,
  profile,
  unit,
}: {
  activities: AnalysisActivity[]
  profile: HrProfile
  unit: Unit
}) {
  const points: Point[] = activities
    .filter(a => a.avgPace && a.avgHeartRate && isZone2(a.avgHeartRate, zonesOn(profile, a.date)))
    .map(a => ({
      ts: new Date(a.date).getTime(),
      name: a.name,
      paceKm: a.avgPace as number,
      pace: unit === 'mi' ? (a.avgPace as number) * KM_PER_MILE : (a.avgPace as number),
      hr: a.avgHeartRate as number,
    }))
    .sort((a, b) => a.ts - b.ts)

  const { layers, toggle } = useTrendLayers('aerobic-pace')
  const ts = points.map(p => p.ts)
  const fit = theilSen(ts, points.map(p => p.pace))
  const status = trendStatus(ts, fit)
  const rolling = rollingMedian(points.map(p => p.pace))
  const data: Point[] = points.map((p, i) => ({ ...p, trend: fit?.at(p.ts), rolling: rolling[i] }))

  // Pace is min per unit; negative slope = getting faster.
  const secPerMonth = fit ? Math.round(fit.slopePerDay * 30 * 60) : 0
  const summary = (
    <TrendSummary status={status} ts={ts}>
      <span className={secPerMonth < 0 ? 'text-emerald-600 font-medium' : secPerMonth > 0 ? 'text-rose-600 font-medium' : 'font-medium'}>
        {secPerMonth === 0
          ? 'flat'
          : `${Math.abs(secPerMonth)} s/${unit} ${secPerMonth < 0 ? 'faster' : 'slower'} per month`}
      </span>
    </TrendSummary>
  )
  const fadeDots = layers.trend || layers.rolling

  const current = zonesOn(profile, new Date())

  function formatTick(pace: number) {
    const m = Math.floor(pace)
    const s = Math.round((pace - m) * 60)
    return `${m}:${String(s).padStart(2, '0')}`
  }

  return (
    <ChartCard
      title="Aerobic Pace"
      help="aerobic-pace"
      subtitle={`Average pace of easy (Zone 2) runs in the selected range — currently ${current.zone2Min}–${current.easyMax} bpm, with each run judged by your zones on its date. The axis is flipped so an upward trend = faster easy pace — the number that predicts marathon potential.`}
    >
      {points.length < 3 ? (
        <ChartEmpty message="Need at least 3 easy (Zone 2) runs with pace and HR data in this date range." />
      ) : (
        <>
        <TrendToggles layers={layers} onToggle={toggle} color={COLOR} strong={STRONG} summary={summary} />
        <ResponsiveContainer width="100%" height={256}>
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -8 }}>
            <CartesianGrid stroke="#f4f4f5" />
            <XAxis
              dataKey="ts"
              type="number"
              domain={['dataMin', 'dataMax']}
              tickFormatter={ts => format(ts, 'MMM d')}
              tick={{ fontSize: 12, fill: '#71717a' }}
              tickLine={false}
              axisLine={{ stroke: '#e4e4e7' }}
            />
            <YAxis
              dataKey="pace"
              reversed
              domain={['auto', 'auto']}
              tickFormatter={formatTick}
              tick={{ fontSize: 12, fill: '#71717a' }}
              tickLine={false}
              axisLine={{ stroke: '#e4e4e7' }}
              unit={`/${unit}`}
              width={72}
            />
            <Tooltip
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as Point | undefined
                if (!active || !p) return null
                return (
                  <div className="bg-white border border-zinc-200 rounded-lg shadow-sm px-3 py-2 text-xs">
                    <p className="font-medium text-zinc-900">{p.name}</p>
                    <p className="text-zinc-500 mt-0.5">{format(p.ts, 'MMM d, yyyy')}</p>
                    <p className="text-zinc-700 mt-1">
                      {formatPace(p.paceKm, unit)} · {p.hr} bpm
                    </p>
                  </div>
                )
              }}
            />
            <Line
              type="monotone"
              dataKey="pace"
              stroke={layers.connect ? COLOR : 'none'}
              strokeOpacity={fadeDots ? 0.5 : 1}
              strokeWidth={layers.connect && fadeDots ? 1.5 : 2}
              dot={{ r: 3, fill: COLOR, fillOpacity: fadeDots ? 0.45 : 1, strokeWidth: 0 }}
              activeDot={{ r: 4 }}
            />
            {layers.rolling && (
              <Line
                type="monotone"
                dataKey="rolling"
                stroke={STRONG}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={false}
                activeDot={false}
              />
            )}
            {layers.trend && status !== 'insufficient' && (
              <Line
                type="linear"
                dataKey="trend"
                stroke={STRONG}
                strokeWidth={status === 'clear' ? 2.5 : 1.5}
                strokeOpacity={status === 'clear' ? 1 : 0.4}
                dot={false}
                activeDot={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
        </>
      )}
    </ChartCard>
  )
}
