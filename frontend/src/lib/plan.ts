import { searchGuests } from './search'
import type { Assignment, Guest, Table } from './event'

export type Move = { id: string; from: string; to: string }
export type Diff = { added: string[]; moved: Move[]; removed: string[] }

export const capacity = (t: Table) => t.seats + t.wheelchair_spaces

/** Guests at each table, split because wheelchair guests use their own spaces. */
export function countSeated(guests: Pick<Guest, 'id' | 'wheelchair'>[], assignment: Assignment) {
  const counts: Record<string, { seats: number; spaces: number }> = {}
  for (const g of guests) {
    const table = assignment[g.id]
    if (table) (counts[table] ??= { seats: 0, spaces: 0 })[g.wheelchair ? 'spaces' : 'seats']++
  }
  return counts
}

export type TableFilter = 'warm' | 'wheelchair' | 'openSeats'

export function filterTables(
  tables: Table[],
  counts: ReturnType<typeof countSeated>,
  filters: ReadonlySet<TableFilter>,
) {
  return new Set(tables.filter((table) => {
    const { seats = 0, spaces = 0 } = counts[table.id] ?? {}
    return (!filters.has('warm') || table.warm)
      && (!filters.has('wheelchair') || spaces < table.wheelchair_spaces)
      && (!filters.has('openSeats') || seats < table.seats)
  }).map((table) => table.id))
}

export function remainingPlaces(
  tables: Pick<Table, 'seats' | 'wheelchair_spaces'>[],
  guests: Pick<Guest, 'wheelchair'>[],
) {
  const wheelchair = guests.filter((guest) => guest.wheelchair).length
  return {
    seats: tables.reduce((sum, table) => sum + table.seats, 0) - (guests.length - wheelchair),
    spaces: tables.reduce((sum, table) => sum + table.wheelchair_spaces, 0) - wheelchair,
  }
}

export function diff(before: Assignment, after: Assignment): Diff {
  return {
    added: Object.keys(after).filter((id) => !(id in before)),
    removed: Object.keys(before).filter((id) => !(id in after)),
    moved: Object.keys(after)
      .filter((id) => id in before && before[id] !== after[id])
      .map((id) => ({ id, from: before[id], to: after[id] })),
  }
}

/** Only certify the actual diff against this publication, independent of preference optimality. */
export function moveProof(changes: Diff, result: { moves?: number; minimumMovesProven?: boolean }) {
  return result.minimumMovesProven === true && result.moves === changes.moved.length
}

export function summary({ added, moved, removed }: Diff): string {
  const parts = [
    `${added.length} added`,
    `${moved.length} existing guest${moved.length === 1 ? '' : 's'} moved`,
  ]
  if (removed.length) parts.push(`${removed.length} removed`)
  return parts.join(' · ')
}

/** Quote cells that need it, and keep names starting with = + - @ from running as spreadsheet formulas. */
function csvCell(text: string): string {
  const s = /^[=+\-@]/.test(text) ? `'${text}` : text
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

/** The printable usher roster: every seated guest, sorted by name. */
export function rosterCsv(assignment: Assignment, guests: Pick<Guest, 'id' | 'name'>[]): string {
  const rows = guests
    .filter((g) => g.id in assignment)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((g) => `${csvCell(g.name)},${assignment[g.id]}`)
  return ['Guest,Table', ...rows].join('\n') + '\n'
}

export function findGuests<T extends Pick<Guest, 'id' | 'name'>>(query: string, guests: T[], assignment: Assignment, limit = 5) {
  const q = query.trim().toLowerCase()
  if (!q) return []
  return searchGuests(q, guests.filter((g) => g.id in assignment))
    .slice(0, limit)
    .map((g) => ({ guest: g, table: assignment[g.id] }))
}
