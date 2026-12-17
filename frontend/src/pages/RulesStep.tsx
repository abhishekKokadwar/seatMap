import { HeartHandshake, Plus, ShieldCheck, Split, X } from 'lucide-react'
import { useState } from 'react'
import { GuestPicker } from '../components/GuestPicker'
import { NextLink } from '../components/NextLink'
import { Segmented } from '../components/ui'
import { ruleProblem, type Pair, type RuleKind } from '../lib/event'
import { NEEDS } from '../lib/needs'
import type { StepProps } from '../lib/step'

const KINDS = {
  together: { label: 'Sit together', verb: 'sits with', icon: HeartHandshake },
  apart: { label: 'Keep apart', verb: 'stays apart from', icon: Split },
} as const

export function RulesStep({ event, update, updateWithUndo, nextHref }: StepProps) {
  const [kind, setKind] = useState<RuleKind>('together')
  const [a, setA] = useState<string | null>(null)
  const [b, setB] = useState<string | null>(null)
  const name = Object.fromEntries(event.guests.map((g) => [g.id, g.name]))
  const problem = a && b ? ruleProblem(event, kind, [a, b]) : null
  const rules = (['together', 'apart'] as const).flatMap((k) => event[k].map((pair) => ({ kind: k, pair })))
  const automatic = NEEDS.map((n) => ({ ...n, count: event.guests.filter((g) => g[n.key]).length })).filter((n) => n.count)
  const families = new Set(event.guests.map((g) => g.household).filter(Boolean)).size

  const add = () => {
    if (!a || !b || problem) return
    const pair: Pair = [a, b]
    update((e) => ({ ...e, [kind]: [...e[kind], pair] }))
    setA(null)
    setB(null)
  }

  return (
    <div className="split">
      <section className="card" aria-labelledby="rules-title">
        <div className="card-head">
          <h2 id="rules-title">Who sits together, who stays apart</h2>
        </div>
        {event.guests.length < 2 ? (
          <div className="empty">
            <h3>Add guests first</h3>
            <p className="muted">A rule connects two guests, so you need at least two on the list.</p>
          </div>
        ) : (
          <>
            <form
              className="rule-form"
              onSubmit={(e) => {
                e.preventDefault()
                add()
              }}
            >
              <Segmented
                legend="These two guests must"
                options={[
                  { value: 'together', label: KINDS.together.label },
                  { value: 'apart', label: KINDS.apart.label },
                ]}
                value={kind}
                onChange={setKind}
              />
              <div className="field-pair">
                <GuestPicker label="First guest" guests={event.guests} value={a} onChange={setA} />
                <GuestPicker label="Second guest" guests={event.guests} value={b} onChange={setB} />
              </div>
              {problem && <p className="form-error" role="alert">{problem}</p>}
              <button className="secondary" disabled={!a || !b || !!problem}>
                <Plus size={18} aria-hidden /> Add rule
              </button>
            </form>

            {rules.length ? (
              <ul className="rules" aria-label="Rules">
                {rules.map(({ kind: k, pair }) => {
                  const { icon: Icon, verb } = KINDS[k]
                  return (
                    <li key={`${k}-${pair.join('-')}`} className={k}>
                      <Icon size={20} aria-hidden />
                      <span><strong>{name[pair[0]]}</strong> {verb} <strong>{name[pair[1]]}</strong></span>
                      <button
                        type="button"
                        className="icon-button"
                        aria-label={`Remove rule: ${name[pair[0]]} ${verb} ${name[pair[1]]}`}
                        onClick={() => updateWithUndo('Rule removed', (e) => ({ ...e, [k]: e[k].filter((p) => p !== pair) }))}
                      >
                        <X size={18} aria-hidden />
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="nothing">No rules yet. They are optional, so you can go straight to seating.</p>
            )}
          </>
        )}
      </section>

      <aside className="panel">
        <section className="card" aria-labelledby="auto-title">
          <h2 id="auto-title"><ShieldCheck size={20} aria-hidden /> Already taken care of</h2>
          <ul className="need-key">
            {automatic.map(({ key, icon: Icon, label, count, promise }) => (
              <li key={key}>
                <Icon size={18} aria-hidden />
                <span><strong>{label} ({count})</strong>: {promise}.</span>
              </li>
            ))}
            {families > 0 && (
              <li>
                <HeartHandshake size={18} aria-hidden />
                <span><strong>Families ({families})</strong>: kept at one table when possible.</span>
              </li>
            )}
            {!automatic.length && !families && <li>Needs and families from your guest list appear here.</li>}
          </ul>
        </section>
        <NextLink href={nextHref}>Next: seating</NextLink>
      </aside>
    </div>
  )
}
