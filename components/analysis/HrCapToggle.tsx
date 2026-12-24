/** Checkbox that hides runs or splits whose average heart rate is above the easy zone. */
export default function HrCapToggle({
  noun,
  cap,
  checked,
  onChange,
}: {
  /** What gets hidden, plural: "runs", "miles". */
  noun: string
  cap: number // bpm
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2 text-xs text-zinc-600">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="rounded border-zinc-300"
      />
      Hide {noun} above {cap} bpm
    </label>
  )
}
