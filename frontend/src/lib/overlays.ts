import type { Table } from './event'

export type Overlay = 'seating' | 'temperature' | 'accessibility'

export function hallTotals(tables: Table[]) {
  return {
    warm: tables.filter(t => t.warm).length,
    draughty: tables.filter(t => t.draughty).length,
    neutral: tables.filter(t => !t.warm && !t.draughty).length,
    stepFree: tables.filter(t => t.accessible).length,
    spaces: tables.reduce((sum, t) => sum + t.wheelchair_spaces, 0),
  }
}

export function accessLabel(table: Table, used: number | null) {
  if (!table.wheelchair_spaces) return table.accessible ? 'Step-free' : 'Steps'
  if (used === null) return table.wheelchair_spaces + (table.wheelchair_spaces === 1 ? ' space' : ' spaces')
  return Math.max(0, table.wheelchair_spaces - used) + ' free'
}
