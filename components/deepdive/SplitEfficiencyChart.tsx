'use client'

import { useState } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import ChartCard, { ChartEmpty } from '@/components/analysis/ChartCard'
import HrCapToggle from '@/components/analysis/HrCapToggle'
import { splitEfficiency, type Split } from '@/lib/runAnalysis'
import { KM_PER_MILE, formatPace, type Unit } from '@/lib/units'

const COLOR = '#3b82f6'

interface Point {
  index: number
  ef: number | null // null = hidden by the heart-rate filter, drawn as a gap
  hr: number
  paceKm: number
}

/** Aerobic efficiency of each full mile (or km) of one run. */
export default function SplitEfficiencyChart({
  splits,
  unit,
  hrCap,
}: {
  splits: Split[]
  unit: Unit
  /** Top of the easy zone on the day of the run, bpm. */
  hrCap: number
}) {
  const [capped, setCapped] = useState(false)

  const unitName = unit === 'mi' ? 'mile' : 'kilometer'
  const splitMeters = unit === 'mi' ? KM_PER_MILE * 1000 : 1000
  const points: Point[] = splits.flatMap(s => {
    const ef = splitEfficiency(s)
    // The trailing partial split is too short to compare with full ones.
    if (ef === null || s.avgHr === null || s.distanceM < splitMeters * 0.98) return []
    const hidden = capped && s.avgHr > hrCap
    return [{ index: s.index, ef: hidden ? null : ef, hr: s.avgHr, paceKm: s.paceMinPerKm }]
  })
  const shown = points.flatMap(p => (p.ef === null ? [] : [p.ef]))
  const average = shown.length ? shown.reduce((sum, ef) => sum + ef, 0) / shown.length : null

  return (
    <ChartCard
      title={`Aerobic Efficiency by ${unit === 'mi' ? 'Mile' : 'Kilometer'}`}
      help="aerobic-efficiency"
      subtitle={`Meters per minute, per heartbeat, for each full ${unitName}. The first one usually reads high because heart rate takes time to climb.`}
    >
      {points.length === 0 ? (
        <ChartEmpty message={`Need at least one full ${unitName} with heart rate data.`} />
      ) : (
        <>
          <div className="-mt-2 mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
            <p>
              {average !== null && (
                <>
                  Average: <span className="font-medium">{average.toFixed(2)}</span> ·{' '}
                </>
              )}
              {shown.length} of {points.length} {unitName}s shown
            </p>
            <HrCapToggle noun={`${unitName}s`} cap={hrCap} checked={capped} onChange={setCapped} />
          </div>
          {average === null ? (
            <ChartEmpty message={`Every full ${unitName} of this run averaged above ${hrCap} bpm.`} />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={points} margin={{ top: 8, right: 8, bottom: 4, left: -16 }}>
                <CartesianGrid stroke="#f4f4f5" />
                <XAxis
                  dataKey="index"
                  tickFormatter={i => `${unit} ${i}`}
                  padding={{ left: 16, right: 16 }}
                  tick={{ fontSize: 12, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e4e4e7' }}
                />
                <YAxis
                  domain={['auto', 'auto']}
                  tickFormatter={v => v.toFixed(2)}
                  tick={{ fontSize: 12, fill: '#71717a' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e4e4e7' }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    const p = payload?.[0]?.payload as Point | undefined
                    if (!active || !p || p.ef === null) return null
                    return (
                      <div className="bg-white border border-zinc-200 rounded-lg shadow-sm px-3 py-2 text-xs">
                        <p className="font-medium text-zinc-900 capitalize">
                          {unitName} {p.index}
                        </p>
                        <p className="text-zinc-700 mt-1">{p.ef.toFixed(2)} m/min per bpm</p>
                        <p className="text-zinc-500 mt-0.5">
                          {formatPace(p.paceKm, unit)} · {p.hr} bpm
                        </p>
                      </div>
                    )
                  }}
                />
                <ReferenceLine y={average} stroke="#a1a1aa" strokeDasharray="6 4" />
                <Line
                  type="linear"
                  dataKey="ef"
                  stroke={COLOR}
                  strokeWidth={2}
                  dot={{ r: 4, fill: COLOR, strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </>
      )}
    </ChartCard>
  )
}
