'use client'

import { useMemo, useState } from 'react'
import { endOfDay, startOfDay, subDays } from 'date-fns'
import DateRangeSlider from '@/components/DateRangeSlider'
import UnitToggle from '@/components/UnitToggle'
import { useUnit } from '@/lib/useUnit'
import {
  acuteChronicRatio,
  fitnessFatigue,
  longRunByWeek,
  weeklyVolume,
  weeklyTimeInZones,
  withoutExcluded,
  type AnalysisActivity,
  type HrProfile,
  zonesOn,
} from '@/lib/analysis'
import { dayKeyInZone } from '@/lib/activitySummary'
import { planNextWeek, type RaceWeekHint } from '@/lib/trainingPlan'
import AerobicScatter from './AerobicScatter'
import EfficiencyTrend from './EfficiencyTrend'
import ZoneDistribution from './ZoneDistribution'
import RunningForm from './RunningForm'
import RunWalkSplit from './RunWalkSplit'
import WeeklyVolumeChart from './WeeklyVolumeChart'
import FitnessFatigue from './FitnessFatigue'
import LoadRatioCard from './LoadRatioCard'
import LongRunProgression from './LongRunProgression'
import TrainingPlanCard from './TrainingPlanCard'
import WeatherPerformance from './WeatherPerformance'
import Zone2PaceTrend from './Zone2PaceTrend'

export default function AnalysisView({
  activities,
  profile,
  timeZone,
  isDemo = false,
  raceHint = null,
}: {
  activities: AnalysisActivity[]
  profile: HrProfile
  timeZone: string
  /** Public demo: open on every run (they're spread out) and don't print the age. */
  isDemo?: boolean
  /** This week of the nearest race plan; the 7-day plan follows it. */
  raceHint?: RaceWeekHint | null
}) {
  const { unit, changeUnit } = useUnit()

  const today = useMemo(() => startOfDay(new Date()), [])
  const domainMin = useMemo(() => {
    const earliest = activities.reduce(
      (min, a) => Math.min(min, new Date(a.date).getTime()),
      today.getTime(),
    )
    return startOfDay(new Date(earliest))
  }, [activities, today])

  const defaultFrom = isDemo ? domainMin : subDays(today, 14)
  const [range, setRange] = useState({
    from: defaultFrom < domainMin ? domainMin : defaultFrom,
    to: today,
  })

  const inRange = useMemo(() => {
    const from = startOfDay(range.from).getTime()
    const to = endOfDay(range.to).getTime()
    return activities.filter(a => {
      const t = new Date(a.date).getTime()
      return t >= from && t <= to
    })
  }, [activities, range])

  const zones = useMemo(() => zonesOn(profile, today), [profile, today])
  const weeklyZones = useMemo(() => weeklyTimeInZones(inRange, profile), [inRange, profile])
  const weeklyVol = useMemo(() => weeklyVolume(inRange, range.from, range.to), [inRange, range])
  // Training load skips runs with known-bad data (EXCLUDED_ACTIVITY_IDS).
  const load = useMemo(
    () => fitnessFatigue(withoutExcluded(activities), profile),
    [activities, profile],
  )
  const loadRatio = useMemo(() => acuteChronicRatio(load), [load])
  const plan = useMemo(
    () =>
      planNextWeek({ activities, profile, timeZone, today: dayKeyInZone(new Date(), timeZone), race: raceHint }),
    [activities, profile, timeZone, raceHint],
  )
  const longRuns = useMemo(() => longRunByWeek(activities), [activities])

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Analysis</h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            {inRange.length} {inRange.length === 1 ? 'run' : 'runs'} in the selected range · easy ≤{' '}
            {zones.easyMax}, hard ≥ {zones.hardMin} bpm
            {isDemo
              ? ' (Maffetone zones)'
              : zones.basis === 'age'
              ? ` today (age ${zones.age}); each run uses your age on its date`
              : ' (from your highest recorded HR — set your birthday in Settings)'}
          </p>
        </div>
        <UnitToggle unit={unit} onChange={changeUnit} />
      </div>

      <DateRangeSlider
        min={domainMin}
        max={today}
        from={range.from}
        to={range.to}
        onChange={(from, to) => setRange({ from, to })}
      />

      <WeeklyVolumeChart weekly={weeklyVol} unit={unit} />

      {/* Aerobic development — driven by the date range above */}
      <AerobicScatter activities={inRange} unit={unit} />
      <div className="grid gap-6 lg:grid-cols-2">
        <EfficiencyTrend activities={inRange} hrCap={zones.easyMax} />
        <Zone2PaceTrend activities={inRange} profile={profile} unit={unit} />
      </div>
      <ZoneDistribution weekly={weeklyZones} />
      <RunningForm activities={inRange} profile={profile} unit={unit} />
      <RunWalkSplit activities={inRange} />
      <WeatherPerformance activities={inRange} unit={unit} />

      {/* Training load — fixed windows, independent of the slider */}
      <div>
        <h2 className="text-base font-semibold text-zinc-900">Training Load & Race Readiness</h2>
        <p className="text-sm text-zinc-500 mt-0.5 mb-4">
          Computed from your full history — these windows are fixed, not affected by the date range
          above.
        </p>
        <div className="space-y-6">
          <FitnessFatigue load={load} />
          <div className="grid gap-6 lg:grid-cols-2">
            <LoadRatioCard ratio={loadRatio} />
            <TrainingPlanCard plan={plan} unit={unit} />
          </div>
        </div>
      </div>
      <LongRunProgression weeks={longRuns} unit={unit} />
    </div>
  )
}
