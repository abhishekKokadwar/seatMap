import type { Assignment, Pair, WeddingEvent } from './event'
import type { Move } from './plan'

type Rules = Pick<WeddingEvent, 'guests' | 'tables' | 'locks' | 'together' | 'apart'>

function partners(pairs: Pair[], id: string) {
  return pairs.flatMap(([a, b]) => a === id ? [b] : b === id ? [a] : [])
}

/**
 * Check the local effect of reversing ONE move, holding the rest of the
 * validated preview fixed. This cannot establish a unique optimal solution.
 */
export function explainMove(event: Rules, before: Assignment, after: Assignment, move: Move): string[] {
  const { id, from, to } = move
  const { guests, tables, locks, together, apart } = event
  const guest = guests.find(g => g.id === id)
  if (!guest || from === to || before[id] !== from || after[id] !== to) return []
  const table = tables.find(t => t.id === from)
  if (!table) return [`${from} is no longer in the hall.`]
  const name = (key: string) => guests.find(g => g.id === key)?.name ?? 'a guest'
  const reasons: string[] = []
  if (locks?.[id] === to) reasons.push(`A table lock requires ${guest.name} to sit at ${to}.`)
  if (guest.needs_warm && !table.warm) reasons.push(`${from} does not meet the warmth requirement.`)
  if (guest.needs_draught_free && table.draughty) reasons.push(`${from} has a draught. ${guest.name} needs a draught-free table.`)
  if (guest.needs_accessible && !table.accessible) reasons.push(`${from} has no step-free route.`)

  const companion = partners(together, id).find(other => after[other] === to)
  if (companion) reasons.push(`${guest.name} must sit with ${name(companion)}, who is at ${to} in this preview.`)
  const conflict = partners(apart, id).find(other => after[other] === from)
  if (conflict) reasons.push(`${guest.name} must sit apart from ${name(conflict)}, who is at ${from} in this preview.`)

  // Wheelchair spaces and ordinary seats are separate capacity pools.
  const capacity = guest.wheelchair ? table.wheelchair_spaces : table.seats
  const occupants = guests.filter(g => after[g.id] === from && g.wheelchair === guest.wheelchair)
  if (occupants.length >= capacity) {
    const kind = guest.wheelchair ? 'wheelchair space' : 'ordinary seat'
    if (capacity === 0) {
      reasons.push(`${from} has no ${kind}s.`)
    } else {
      const newcomers = occupants.filter(g => !Object.hasOwn(before, g.id))
      const arrival = newcomers.find(g => locks?.[g.id] === from ||
        partners(together, g.id).some(other => locks?.[other] === from)) ?? newcomers[0]
      if (arrival) {
        const anchor = partners(together, arrival.id).find(other => locks?.[other] === from)
        if (locks?.[arrival.id] === from) reasons.push(`${arrival.name} joined the guest list with a lock at ${from}.`)
        else if (anchor) reasons.push(`${arrival.name} must sit with ${name(anchor)}, who is locked to ${from}.`)
        else reasons.push(`${arrival.name} is newly seated at ${from} in this preview.`)
      }
      reasons.push(`Keeping ${guest.name} at ${from} would require ${occupants.length + 1} ${kind}s. ${from} has ${capacity}.`)
    }
  }
  return reasons.length ? reasons : [
    'Returning this guest alone would break no hard rule. The solver did not report a specific reason for this choice.',
  ]
}
