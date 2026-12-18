import { HeartHandshake, Plus, UserMinus, Users, X } from 'lucide-react'
import { useState } from 'react'
import { relationProblem, type RelationKind } from '../lib/event'
import type { StepProps } from '../lib/step'
import { GuestPicker } from './GuestPicker'
import { Segmented } from './ui'

const KINDS: Record<RelationKind, { label: string; verb: string; icon: typeof Users }> = {
  close: { label: 'Close', verb: 'is close to', icon: HeartHandshake },
  knows: { label: 'Know', verb: 'knows', icon: Users },
  avoid: { label: 'Avoid', verb: 'would rather not sit with', icon: UserMinus },
}

/** Wishes, not rules: the solver tries to honour them after every rule and need is met. */
export function Relations({ event, update, updateWithUndo }: Pick<StepProps, 'event' | 'update' | 'updateWithUndo'>) {
  const [kind, setKind] = useState<RelationKind>('knows')
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const relations = event.relations ?? []
  const name = Object.fromEntries(event.guests.map((g) => [g.id, g.name]))
  const problem = a && b ? relationProblem(event, kind, a, b) : null

  if (event.guests.length < 2) return null
  return (
    <section className="card" aria-labelledby="relations-title">
      <h2 id="relations-title"><Users size={18} aria-hidden /> Who knows whom</h2>
      <p className="muted">Wishes, not rules. SeatMap makes sure nobody sits among strangers, then seats friends together where it can.</p>
      <form
        className="rule-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!a || !b || problem) return
          update((now) => ({ ...now, relations: [...(now.relations ?? []), { a, b, kind }] }))
          setA(null)
          setB(null)
        }}
      >
        <Segmented
          legend="These two guests"
          options={(Object.keys(KINDS) as RelationKind[]).map((value) => ({ value, label: KINDS[value].label }))}
          value={kind}
          onChange={setKind}
        />
        <div className="field-pair">
          <GuestPicker label="One guest" guests={event.guests} value={a} onChange={setA} />
          <GuestPicker label="Other guest" guests={event.guests} value={b} onChange={setB} />
        </div>
        {problem && <p className="form-error" role="alert">{problem}</p>}
        <button className="secondary" disabled={!a || !b || !!problem}>
          <Plus size={18} aria-hidden /> Add pair
        </button>
      </form>
      {relations.length > 0 ? (
        <ul className="rules" aria-label="Who knows whom">
          {relations.map((r) => {
            const { icon: Icon, verb } = KINDS[r.kind]
            const text = `${name[r.a]} ${verb} ${name[r.b]}`
            return (
              <li key={`${r.kind}-${r.a}-${r.b}`} className={r.kind === 'avoid' ? 'apart' : 'together'}>
                <Icon size={20} aria-hidden />
                <span><strong>{name[r.a]}</strong> {verb} <strong>{name[r.b]}</strong></span>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove: ${text}`}
                  onClick={() => updateWithUndo('Removed', (now) => ({
                    ...now,
                    relations: (now.relations ?? []).filter((x) => x !== r),
                  }))}
                >
                  <X size={18} aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="nothing">Nobody added yet. Families already count as people who know each other.</p>
      )}
    </section>
  )
}
