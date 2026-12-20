import type { HallSetup } from './layout'

export type Table = {
  id: string
  seats: number
  wheelchair_spaces: number
  warm: boolean
  draughty: boolean
  accessible: boolean
}

export type Guest = {
  id: string
  name: string
  household: string
  wheelchair: boolean
  needs_warm: boolean
  needs_draught_free: boolean
  needs_accessible: boolean
  prefers_warm: boolean
}

export type Need = Exclude<keyof Guest, 'id' | 'name' | 'household'>
export type Pair = [string, string]
export type RuleKind = 'together' | 'apart'

/** A preference, never a promise: close and knows pull guests together, avoid pushes apart. */
export type RelationKind = 'close' | 'knows' | 'avoid'
export type Relation = { a: string; b: string; kind: RelationKind }

/** Missed wishes, counted by the solver's independent checker. */
export type Score = {
  alone: number
  household_splits: number
  close_apart: number
  knows_apart: number
  avoid_shared: number
  warm_missed: number
  total: number
  bound?: number
  proven_gap?: number
}

/** Guest id -> table id. */
export type Assignment = Record<string, string>

export type SolverResult = {
  status: 'optimal' | 'feasible' | 'infeasible' | 'unknown' | 'invalid'
  moves?: number
  solve_seconds?: number
  hard_rule_violations?: number
  minimum_moves_proven?: boolean
  assignment?: Assignment
  messages: string[]
  score?: Score
  /** The same counts for a simple planner: needs first, then households in list order. */
  baseline?: Score
  /** When rules clash: changes the solver has checked would make a seating possible. */
  fixes?: { rule: string; text: string }[]
}

export type Seating = {
  baseVersion?: number
  moves?: number
  solveSeconds?: number
  hardRuleViolations?: number
  minimumMovesProven?: boolean
  status: 'optimal' | 'feasible'
  assignment: Assignment
  seconds: number
  score?: Score
  baseline?: Score
  /** The hall, guests or rules changed after this seating was generated. */
  stale: boolean
}

export type WeddingEvent = {
  name: string
  date: string // yyyy-mm-dd
  venue: string
  hall: HallSetup
  tables: Table[]
  guests: Guest[]
  together: Pair[]
  apart: Pair[]
  locks?: Assignment
  relations?: Relation[]
  seating: Seating | null
}

export type EventSummary = {
  id: string
  name: string
  date: string
  venue: string
  guests: number
  tables: number
  seated: boolean
}

export const MAX_TABLES = 100 // the API's limits
export const MAX_GUESTS = 1000
export const MAX_PLACES = 20 // chairs that still fit around one table

export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)

export function newGuest(name: string, household = '', needs: Partial<Record<Need, boolean>> = {}): Guest {
  return {
    id: newId(),
    name,
    household,
    wheelchair: false,
    needs_warm: false,
    needs_draught_free: false,
    needs_accessible: false,
    prefers_warm: false,
    ...needs,
  }
}

/** Add tables at the end (copying the last table's size) or drop them from the end. */
export function resizeTables(tables: Table[], count: number): Table[] {
  const next = tables.slice(0, count)
  let number = Math.max(0, ...next.map((t) => Number(t.id.slice(1))))
  const { seats, wheelchair_spaces } = tables.at(-1) ?? { seats: 10, wheelchair_spaces: 0 }
  while (next.length < count) {
    number++
    next.push({
      id: `T${String(number).padStart(2, '0')}`,
      seats: seats + wheelchair_spaces,
      wheelchair_spaces: 0,
      warm: false,
      draughty: false,
      accessible: true,
    })
  }
  return next
}

/** Give every table the same number of places; wheelchair spaces stay and count towards it. */
export const setPlaces = (tables: Table[], count: number): Table[] =>
  tables.map((t) => ({ ...t, seats: Math.max(1, count - t.wheelchair_spaces) }))

export type Details = Pick<WeddingEvent, 'name' | 'date' | 'venue'>

export function newEvent(details: Details, expectedGuests = 100): WeddingEvent {
  const tables = Math.min(MAX_TABLES, Math.max(1, Math.ceil(expectedGuests / 10)))
  return {
    ...details,
    hall: { stage: 'top', entrance: 'bottom', dance: 'centre' },
    tables: resizeTables([], tables),
    guests: [],
    together: [],
    apart: [],
    seating: null,
  }
}

export const places = (tables: Table[]) => tables.reduce((n, t) => n + t.seats + t.wheelchair_spaces, 0)

export function removeGuest(event: WeddingEvent, id: string): WeddingEvent {
  const keep = (p: Pair) => !p.includes(id)
  return {
    ...event,
    guests: event.guests.filter((g) => g.id !== id),
    together: event.together.filter(keep),
    apart: event.apart.filter(keep),
    relations: (event.relations ?? []).filter((r) => r.a !== id && r.b !== id),
    locks: Object.fromEntries(Object.entries(event.locks ?? {}).filter(([guest]) => guest !== id)),
  }
}

/** Everyone tied to `id` through "sit together" rules, directly or through others. */
export function companions(together: Pair[], id: string): Set<string> {
  const group = new Set([id])
  for (let size = 0; size !== group.size; ) {
    size = group.size
    for (const [a, b] of together) if (group.has(a) || group.has(b)) group.add(a).add(b)
  }
  return group
}

/** Why this rule cannot be added, or null when it can. */
export function ruleProblem(event: WeddingEvent, kind: RuleKind, [a, b]: Pair): string | null {
  if (a === b) return 'Choose two different guests.'
  const same = ([x, y]: Pair) => (x === a && y === b) || (x === b && y === a)
  if (event[kind].some(same)) return 'This rule is already on the list.'
  if (kind === 'apart')
    return companions(event.together, a).has(b) ? 'Other rules already keep these two together.' : null
  const group = companions([...event.together, [a, b]], a)
  return event.apart.some(([x, y]) => group.has(x) && group.has(y))
    ? 'This would seat together two guests who must be kept apart.'
    : null
}

/** Why this relation cannot be added, or null when it can. */
export function relationProblem(event: WeddingEvent, kind: RelationKind, a: string, b: string): string | null {
  if (a === b) return 'Choose two different guests.'
  const same = (r: Relation) => r.kind === kind && ((r.a === a && r.b === b) || (r.a === b && r.b === a))
  return (event.relations ?? []).some(same) ? 'These two are already on the list.' : null
}

/** Exactly what the solver reads; a change to any of it makes the seating out of date. */
export const solverInput = ({ guests, tables, together, apart, locks = {}, relations = [] }: WeddingEvent) =>
  ({ guests, tables, together, apart, locks, relations })

export function sameSolverInput(a: WeddingEvent, b: WeddingEvent): boolean {
  return a.guests === b.guests && a.tables === b.tables && a.together === b.together && a.apart === b.apart && a.locks === b.locks && a.relations === b.relations
}

/** How well a seating meets the wishes the solver tries, but does not promise, to meet. */
export function wishes(event: WeddingEvent, assignment: Assignment) {
  const warm = new Set(event.tables.filter((t) => t.warm).map((t) => t.id))
  const likeWarm = event.guests.filter((g) => g.prefers_warm)
  const families = new Map<string, string[]>()
  for (const g of event.guests) if (g.household) families.set(g.household, [...(families.get(g.household) ?? []), g.id])
  const real = [...families.values()].filter((ids) => ids.length > 1)
  return {
    likeWarm: likeWarm.length,
    gotWarm: likeWarm.filter((g) => warm.has(assignment[g.id])).length,
    families: real.length,
    familiesTogether: real.filter((ids) => new Set(ids.map((id) => assignment[id])).size === 1).length,
  }
}

export type Publication = {
  version: number
  // Older snapshots predate wheelchair tracking.
  guests: { id: string; name: string; wheelchair?: boolean }[]
  assignment: Record<string, string>
}

/** The hall editor removes tables from the end. Keep every locked table in the hall. */
export function minimumTableCount(event: WeddingEvent) {
  const locked = new Set(Object.values(event.locks ?? {}))
  return Math.max(1, event.tables.findLastIndex((table) => locked.has(table.id)) + 1)
}

export function setTableLock(event: WeddingEvent, guest: string, table: string | null): WeddingEvent {
  const locks = { ...event.locks }
  if (table === null) delete locks[guest]
  else locks[guest] = table
  return { ...event, locks }
}
