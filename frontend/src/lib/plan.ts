import type { Assignment, Guest, Table } from './event'

export type Move = { id: string; from: string; to: string }
export type Diff = { added: string[]; moved: Move[]; removed: string[] }

export const capacity = (t: Table) => t.seats + t.wheelchair_spaces

export function diff(before: Assignment, after: Assignment): Diff {
  return {
    added: Object.keys(after).filter((id) => !(id in before)),
    removed: Object.keys(before).filter((id) => !(id in after)),
    moved: Object.keys(after)
      .filter((id) => id in before && before[id] !== after[id])
      .map((id) => ({ id, from: before[id], to: after[id] })),
  }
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
  return guests
    .filter((g) => g.id in assignment && g.name.toLowerCase().includes(q))
    .slice(0, limit)
    .map((g) => ({ guest: g, table: assignment[g.id] }))
}
