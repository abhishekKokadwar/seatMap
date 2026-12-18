import { Loader2, Minus, Plus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/** Native modal: the browser handles focus trapping, Escape and the backdrop. */
export function Dialog({ title, onClose, children, drawer }: { drawer?: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog className={drawer ? "rsvp-drawer" : undefined} ref={ref} aria-labelledby={titleId} onClose={onClose}>
      <header className="dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={() => ref.current?.close()}>
          <X size={20} aria-hidden />
        </button>
      </header>
      {children}
    </dialog>
  )
}

export const Spinner = () => <Loader2 size={18} className="spin" aria-hidden />

type StepperProps = {
  label: string
  /** null when the selected tables differ. */
  value: number | null
  min: number
  max: number
  onChange: (value: number) => void
}

/** Number field with minus and plus. Typed values apply on Enter or when leaving the field. */
export function NumberStepper({ label, value, min, max, onChange }: StepperProps) {
  const id = useId()
  const [draft, setDraft] = useState<string | null>(null) // text being typed, if any
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n)))
  const commit = () => {
    if (draft !== null && draft.trim() !== '' && Number.isFinite(Number(draft))) {
      const next = clamp(Number(draft))
      if (next !== value) onChange(next)
    }
    setDraft(null)
  }
  return (
    <div className="field-row">
      <label htmlFor={id}>{label}</label>
      <div className="number-stepper">
        <button type="button" aria-label={`Fewer: ${label}`} disabled={(value ?? max) <= min} onClick={() => onChange(clamp((value ?? min) - 1))}>
          <Minus size={16} aria-hidden />
        </button>
        <input
          id={id}
          inputMode="numeric"
          placeholder="Mixed"
          value={draft ?? value ?? ''}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <button type="button" aria-label={`More: ${label}`} disabled={(value ?? min) >= max} onClick={() => onChange(clamp((value ?? min) + 1))}>
          <Plus size={16} aria-hidden />
        </button>
      </div>
    </div>
  )
}

type SegmentedProps<T extends string> = {
  legend: string
  options: readonly { value: T; label: ReactNode }[]
  value: T
  onChange: (value: T) => void
}

/** One choice out of a few, as native radio buttons. */
export function Segmented<T extends string>({ legend, options, value, onChange }: SegmentedProps<T>) {
  const name = useId()
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      <div>
        {options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type SwitchProps = { label: string; hint?: string; icon: ReactNode; checked: boolean; mixed?: boolean; onChange: (on: boolean) => void }

export function Switch({ label, hint, icon, checked, mixed = false, onChange }: SwitchProps) {
  return (
    <label className="switch">
      <span className="switch-icon">{icon}</span>
      <span className="switch-text">
        {label}
        {hint && <small>{mixed ? 'Some of the selected tables' : hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        ref={(el) => {
          if (el) el.indeterminate = mixed
        }}
        onChange={() => onChange(!checked)}
      />
    </label>
  )
}
