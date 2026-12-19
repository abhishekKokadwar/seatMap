import { ArrowRightLeft, UserMinus, UserPlus, MapPin } from 'lucide-react'
import type { Assignment } from '../lib/event'
import type { Diff } from '../lib/plan'

type Props = {
  changes: Diff
  before: Assignment
  after: Assignment
  names: Map<string, string>
  selected: string | null
  onSelect: (id: string) => void
}

export function GuestChanges({ changes, before, after, names, selected, onSelect }: Props) {
  const ids = [...changes.moved.map((move) => move.id), ...changes.added, ...changes.removed]
  if (!ids.length) return <p>Everyone keeps their table.</p>
  return (
    <ul className="guest-changes" aria-label="Guest changes">
      {ids.map((id) => {
        const from = before[id]
        const to = after[id]
        const kind = !from ? 'Added' : !to ? 'Departed' : 'Moved'
        const Icon = !from ? UserPlus : !to ? UserMinus : ArrowRightLeft
        return (
          <li key={id}>
            <button type="button" data-kind={kind} aria-pressed={selected === id} onClick={() => onSelect(id)}>
              <Icon size={18} aria-hidden />
              <span>
                <strong>{names.get(id) ?? id}</strong>
                <span className="change-route">
                  {to ? <>{kind} &middot; {from ?? 'New'} &rarr; {to}</> : <>Departed from {from}</>}
                </span>
              </span>
              {kind === 'Moved' ? <span className="why-label">Why?</span> : <MapPin size={17} aria-hidden />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
