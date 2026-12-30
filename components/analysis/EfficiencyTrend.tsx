'use client'

import { useState } from 'react'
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
import { efficiencyFactor, type AnalysisActivity } from '@/lib/analysis'
import { rollingMedian, theilSen, trendStatus } from '@/lib/trend'
import ChartCard, { ChartEmpty } from './ChartCard'
import HrCapToggle from './HrCapToggle'
import { TrendSummary, TrendToggles, useTrendLayers } from './TrendLayers'

const COLOR = '#3b82f6'
const STRONG = '#1e40af'

interface Point {
  ts: number
  name: string
  ef: number
  hr: number
  trend?: number
  rolling?: number
}

export default function EfficiencyTrend({
  activities,
  hrCap,
}: {
  activities: AnalysisActivity[]
  /** Top of today's easy zone, bpm. */
  hrCap: number
}) {
  const [capped, setCapped] = useState(false)
  const points: Point[] = activities
    .filter(a => !capped || (a.avgHeartRate !== null && a.avgHeartRate <= hrCap))
    .map(a => {
      const ef = efficiencyFactor(a)
      return ef
        ? { ts: new Date(a.date).getTime(), name: a.name, ef, hr: a.avgHeartRate as number }
        : null
    })
    .filter((p): p is Point => p !== null)
    .sort((a, b) => a.ts - b.ts)

  const { layers, toggle } = useTrendLayers('aerobic-efficiency')
  const ts = points.map(p => p.ts)
  const fit = theilSen(ts, points.map(p => p.ef))
  const status = trendStatus(ts, fit)
  const rolling = rollingMedian(points.map(p => p.ef))
  const data: Point[] = points.map((p, i) => ({ ...p, trend: fit?.at(p.ts), rolling: rolling[i] }))

  const perMonth = fit ? fit.slopePerDay * 30 : 0
  const pctPerMonth = fit && points.length ? (perMonth / fit.at(points[0].ts)) * 100 : 0
  const summary = (
    <TrendSummary status={status} ts={ts}>
      <span className={perMonth > 0 ? 'text-emerald-600 font-medium' : perMonth < 0 ? 'text-rose-600 font-medium' : 'font-medium'}>
        {perMonth >= 0 ? '+' : '−'}
        {Math.abs(perMonth).toFixed(3)} per month ({pctPerMonth >= 0 ? '+' : '−'}
        {Math.abs(pctPerMonth).toFixed(1)}%)
      </span>
    </TrendSummary>
  )
  const fadeDots = layers.trend || layers.rolling

  return (
    <ChartCard
      title="Aerobic Efficiency"
      help="aerobic-efficiency"
      subtitle="Meters per minute, per heartbeat (efficiency factor). A rising line means the same cardiovascular effort is producing faster running."
    >
      <div className="-mt-2 mb-4">
        <HrCapToggle noun="runs" cap={hrCap} checked={capped} onChange={setCapped} />
      </div>
      {points.length < 3 ? (
        <ChartEmpty message="Need at least 3 runs with heart rate data in this date range to show a trend." />
      ) : (
        <>
        <TrendToggles layers={layers} onToggle={toggle} color={COLOR} strong={STRONG} summary={summary} />
        <ResponsiveContainer width="100%" height={256}>
          <LineChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: -16 }}>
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
              dataKey="ef"
              tick={{ fontSize: 12, fill: '#71717a' }}
              tickLine={false}
              axisLine={{ stroke: '#e4e4e7' }}
              domain={['auto', 'auto']}
              tickFormatter={v => v.toFixed(2)}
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
                      {p.ef.toFixed(2)} m/min per bpm · {p.hr} bpm
                    </p>
                  </div>
                )
              }}
            />
            <Line
              type="monotone"
              dataKey="ef"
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
