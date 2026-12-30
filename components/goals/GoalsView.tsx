'use client'

import UnitToggle from '@/components/UnitToggle'
import { useUnit } from '@/lib/useUnit'
import type { DistanceRecord } from '@/lib/records'
import type { Prediction } from '@/lib/racePrediction'
import type { Phase } from '@/lib/racePlan'
import RaceGoalCard from './RaceGoalCard'
import GoalForm from './GoalForm'
import PrBoard from './PrBoard'
import PrProgression from './PrProgression'
import WeeklyGoalCard from './WeeklyGoalCard'
import type { WeeklyGoal } from '@/lib/activitySummary'

export interface GoalWithPrediction {
  id: string
  name: string
  date: string
  distance: number // km
  goalTime: number // seconds
  prediction: Prediction | null
  /** Which checks failed, when there is no prediction. */
  missing: string | null
  /** This week of the race plan, while the season is running. */
  week: { number: number; of: number; phase: Phase; cutback: boolean; targetKm: number; doneKm: number } | null
  startsOn: string | null // season start, before it begins
}

export default function GoalsView({
  goals,
  records,
  weeklyGoal,
  isDemo,
}: {
  goals: GoalWithPrediction[]
  records: DistanceRecord[]
  weeklyGoal: WeeklyGoal | null
  isDemo: boolean
}) {
  const { unit, changeUnit } = useUnit()

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-zinc-900">Goals & Records</h1>
          <p className="text-sm text-zinc-500 mt-0.5">
            Race plans, projected finish times, and your all-time best efforts.
          </p>
        </div>
        <UnitToggle unit={unit} onChange={changeUnit} />
      </div>

      <div className="space-y-4">
        <h2 className="text-base font-semibold text-zinc-900">Weekly Goal</h2>
        {/* key: re-seed the form from the saved goal when the unit toggles */}
        <WeeklyGoalCard key={unit} goal={weeklyGoal} unit={unit} readOnly={isDemo} />
      </div>

      <div className="space-y-4">
        <h2 className="text-base font-semibold text-zinc-900">Race Goals</h2>
        {goals.length === 0 ? (
          <div className="bg-white rounded-2xl border border-zinc-200 p-8 text-center text-sm text-zinc-500">
            {isDemo
              ? 'Race goals are hidden in the demo.'
              : <>No race goal yet — add the race you&apos;re training for below.</>}
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {goals.map(g => (
              <RaceGoalCard key={g.id} goal={g} unit={unit} readOnly={isDemo} />
            ))}
          </div>
        )}
        {!isDemo && <GoalForm unit={unit} />}
      </div>

      <div className="space-y-4">
        <h2 className="text-base font-semibold text-zinc-900">Personal Records</h2>
        <PrBoard records={records} unit={unit} />
        <PrProgression records={records} />
      </div>
    </div>
  )
}
