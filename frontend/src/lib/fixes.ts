import type { Guest, Need, WeddingEvent } from './event'

/** One change the solver has checked would make a clashing set of rules seatable again. */
export type Fix = { rule: string; text: string }

/** The solver's need keys (solver/seating/explain.py NEEDS) and the guest fields they switch off. */
const NEED_FIELDS: Record<string, Need> = {
  accessible: 'needs_accessible',
  draught: 'needs_draught_free',
  warm: 'needs_warm',
}

const samePair = (ids: string[]) => ([a, b]: [string, string]) => a === ids[0] && b === ids[1]

/**
 * Apply a fix by its rule id, mirroring the solver's relax(): drop a rule or a lock, drop a
 * need, or add one seat or wheelchair space. Unknown ids leave the event as it is.
 */
export function applyFix(event: WeddingEvent, rule: string): WeddingEvent {
  const [kind, ...ids] = rule.split(':')
  if (kind === 'together' || kind === 'apart')
    return { ...event, [kind]: event[kind].filter((p) => !samePair(ids)(p)) }
  if (kind === 'lock') {
    const { [ids[0]]: _, ...locks } = event.locks ?? {}
    return { ...event, locks }
  }
  if (kind === 'need') {
    const field = NEED_FIELDS[ids[1]]
    if (!field) return event
    return { ...event, guests: event.guests.map((g): Guest => (g.id === ids[0] ? { ...g, [field]: false } : g)) }
  }
  if (kind === 'seats' || kind === 'spaces') {
    const key = kind === 'seats' ? 'seats' : 'wheelchair_spaces'
    return { ...event, tables: event.tables.map((t) => (t.id === ids[0] ? { ...t, [key]: t[key] + 1 } : t)) }
  }
  return event
}
