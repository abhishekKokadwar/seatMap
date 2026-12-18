import { scenario } from '../demo/scenario'
import type { WeddingEvent } from './event'

/** The demo wedding before any late RSVP: 396 guests, 40 tables, no seating yet. */
export function sampleEvent(): WeddingEvent {
  const late = new Set([...scenario.late_rsvp, scenario.blocked_request])
  const guests = scenario.guests.filter((g) => !late.has(g.id))

  // The fixture numbers its households (h00); give each a readable, unique family name.
  const families = new Map<string, string>()
  const used = new Map<string, number>()
  for (const { household, name } of guests) {
    if (families.has(household)) continue
    const surname = name.replace(/\s*\(.*\)/, '').split(' ').at(-1)!
    const n = (used.get(surname) ?? 0) + 1
    used.set(surname, n)
    families.set(household, n === 1 ? surname : `${surname} ${n}`)
  }

  return {
    name: 'Mehta wedding',
    date: '2026-12-28',
    venue: 'Winter reception, Jaipur',
    hall: { stage: 'top', entrance: 'bottom', dance: 'centre' },
    tables: scenario.tables,
    guests: guests.map((g) => ({ ...g, household: families.get(g.household)! })),
    together: [],
    apart: [['g012', 'g016']], // the two uncles
    relations: scenario.relations.filter((r) => !late.has(r.a) && !late.has(r.b)),
    seating: null,
  }
}
