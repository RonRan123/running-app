'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { parseGoalTime } from '@/lib/goalInput'
import { KM_PER_MILE, formatDuration, formatPace, type Unit } from '@/lib/units'

const DISTANCE_PRESETS = [
  { label: '5K', km: 5 },
  { label: '10K', km: 10 },
  { label: 'Half Marathon', km: 21.0975 },
  { label: 'Marathon', km: 42.195 },
]

export interface EditableGoal {
  id: string
  name: string
  date: string // yyyy-MM-dd
  distance: number // km
  goalTime: number // seconds
}

/** Adds a race goal, or edits `goal` when given (then `onClose` ends the edit). */
export default function GoalForm({
  unit,
  goal,
  onClose,
}: {
  unit: Unit
  goal?: EditableGoal
  onClose?: () => void
}) {
  const preset = goal && DISTANCE_PRESETS.find(d => Math.abs(d.km - goal.distance) < 0.01)
  const startMiles = goal && !preset ? String(Number((goal.distance / KM_PER_MILE).toFixed(2))) : ''
  const router = useRouter()
  const [open, setOpen] = useState(!!goal)
  const [name, setName] = useState(goal?.name ?? '')
  const [date, setDate] = useState(goal?.date ?? '')
  const [distanceKm, setDistanceKm] = useState<number | 'custom'>(goal ? (preset?.km ?? 'custom') : 42.195)
  const [customMiles, setCustomMiles] = useState(startMiles)
  const [time, setTime] = useState(goal ? formatDuration(goal.goalTime) : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const distance =
    distanceKm !== 'custom'
      ? distanceKm
      : goal && !preset && customMiles === startMiles
      ? goal.distance // untouched: don't round it
      : Number(customMiles) * KM_PER_MILE
  const goalTime = parseGoalTime(time, distance)

  function close() {
    setOpen(false)
    onClose?.()
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (!(distance > 0)) {
      setError('Enter a custom distance in miles')
      return
    }
    if (goalTime == null) {
      setError('Enter a realistic goal time for the distance, like 3:30:00 or 45:00')
      return
    }

    setSaving(true)
    try {
      const res = await fetch(goal ? `/api/goals/${goal.id}` : '/api/goals', {
        method: goal ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, date, distance, goalTime }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Failed to save goal')
      close()
      if (!goal) {
        setName('')
        setDate('')
        setTime('')
      }
      router.refresh()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save goal')
    } finally {
      setSaving(false)
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="rounded-lg border border-dashed border-zinc-300 text-sm text-zinc-500 hover:text-zinc-900 hover:border-zinc-400 transition-colors px-4 py-3 w-full"
      >
        + Add race goal
      </button>
    )
  }

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-zinc-200 p-5 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-xs text-zinc-500 font-medium">Race name</span>
          <input
            value={name}
            onChange={e => setName(e.target.value)}
            required
            placeholder="NYC Marathon"
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-xs text-zinc-500 font-medium">Race date</span>
          <input
            type="date"
            value={date}
            onChange={e => setDate(e.target.value)}
            required
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="block">
          <span className="text-xs text-zinc-500 font-medium">Distance</span>
          <select
            value={distanceKm === 'custom' ? 'custom' : String(distanceKm)}
            onChange={e =>
              setDistanceKm(e.target.value === 'custom' ? 'custom' : Number(e.target.value))
            }
            className="mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
          >
            {DISTANCE_PRESETS.map(d => (
              <option key={d.label} value={d.km}>
                {d.label}
              </option>
            ))}
            <option value="custom">Custom…</option>
          </select>
        </label>
        {distanceKm === 'custom' ? (
          <label className="block">
            <span className="text-xs text-zinc-500 font-medium">Custom distance (miles)</span>
            <input
              type="number"
              step="any"
              min="0.1"
              value={customMiles}
              onChange={e => setCustomMiles(e.target.value)}
              required
              className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
            />
          </label>
        ) : null}
        <label className="block">
          <span className="text-xs text-zinc-500 font-medium">Goal time (h:mm:ss)</span>
          <input
            value={time}
            onChange={e => setTime(e.target.value)}
            required
            placeholder="3:30:00"
            className="mt-1 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm"
          />
          {goalTime != null && (
            <span className="mt-1 block text-xs text-zinc-500 tabular-nums" aria-live="polite">
              {formatDuration(goalTime)} · {formatPace(goalTime / 60 / distance, unit)}
            </span>
          )}
        </label>
      </div>
      {error ? <p className="text-xs text-red-600">{error}</p> : null}
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-zinc-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save goal'}
        </button>
        <button
          type="button"
          onClick={close}
          className="text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
