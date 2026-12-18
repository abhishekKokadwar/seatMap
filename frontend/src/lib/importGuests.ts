import { newGuest, type Guest, type Need } from './event'

const NEEDS: [Need, RegExp][] = [
  ['wheelchair', /wheel\s?-?chair/i],
  ['prefers_warm', /(likes?|prefers?)\s.*warm/i],
  ['needs_warm', /warm|heater/i],
  ['needs_draught_free', /draught|draft/i],
  ['needs_accessible', /step|stairs|accessible/i],
]
const NAME = /^(full |guest )?name$|^guest$/i
const FAMILY = /^(family|household|group)( name)?$/i
const YES = /^(yes|y|true|1|x|✓)$/i
const NOTHING = /^(no|none|n|false|0|-|)$/i

/** Cells of one line. Excel pastes tabs, CSV files use commas with optional quotes. */
function cells(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim())
  return [...line.matchAll(/(?:^|,)(?:\s*"((?:[^"]|"")*)"\s*|([^,]*))/g)].map(([, quoted, plain]) =>
    (quoted?.replaceAll('""', '"') ?? plain).trim(),
  )
}

const needFor = (text: string) => NEEDS.find(([, pattern]) => pattern.test(text))?.[0]

export type Import = {
  guests: Guest[]
  /** People already on the list, or repeated in the pasted text. */
  duplicates: number
  repeated: string[]
  /** Words in the needs column that match no need we know. */
  unknown: string[]
}

/** Read "Name, Family, needs" lines, or a table whose first row names its columns. */
export function parseGuests(text: string, existing: Guest[] = []): Import {
  const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()
  const seen = new Set(existing.map(g => key(g.name)))
  const repeated = new Set<string>()
  const unknown = new Set<string>()
  const guests: Guest[] = []
  let duplicates = 0

  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map(cells)
  const header = rows[0]?.some((c) => NAME.test(c)) ? rows.shift()! : null
  const nameAt = header ? header.findIndex((c) => NAME.test(c)) : 0
  const familyAt = header ? header.findIndex((c) => FAMILY.test(c)) : 1

  for (const row of rows) {
    const name = row[nameAt]?.slice(0, 80)
    if (!name) continue
    const household = (row[familyAt] ?? '').slice(0, 80)
    if (seen.has(key(name))) {
      duplicates++
      repeated.add(key(name))
    }
    seen.add(key(name))

    const needs: Partial<Record<Need, boolean>> = {}
    row.forEach((cell, i) => {
      if (i === nameAt || i === familyAt) return
      const column = header && needFor(header[i] ?? '')
      if (column) {
        if (YES.test(cell)) needs[column] = true
        return
      }
      for (const word of cell.split(/[;,/+]/).map((w) => w.trim())) {
        if (NOTHING.test(word)) continue
        const need = needFor(word)
        if (need) needs[need] = true
        else unknown.add(word)
      }
    })
    guests.push(newGuest(name, household, needs))
  }
  return { guests, duplicates, repeated: [...repeated], unknown: [...unknown] }
}
