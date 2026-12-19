import { newGuest, type Guest, type Need } from './event'

const NEEDS: [Need, RegExp][] = [
  ['wheelchair', /wheel\s?-?chair/i],
  ['prefers_warm', /(likes?|prefers?)\s.*warm/i],
  ['needs_warm', /\b(?:warm|warmth|heater)\b/i],
  ['needs_draught_free', /draught|draft/i],
  ['needs_accessible', /\b(?:steps?|stairs?|accessible)\b/i],
]
const NAME = /^(full |guest )?name$|^guest$/i
const FAMILY = /^(family|household|group)( name)?$/i
const YES = /^(yes|y|true|1|x|✓)$/i
const NOTHING = /^(no|none|n|false|0|-|)$/i

/** Each record occupies one physical line so errors point to the editable source. */
function cells(line: string): string[] | null {
  const delimiter = line.includes('\t') ? '\t' : ','
  const values: string[] = []
  let start = 0
  while (start <= line.length) {
    while (line[start] === ' ') start++
    if (line[start] === '"') {
      let value = ''
      let i = start + 1
      for (; i < line.length; i++) {
        if (line[i] !== '"') value += line[i]
        else if (line[i + 1] === '"') { value += '"'; i++ }
        else break
      }
      if (i === line.length) return null
      values.push(value.trim())
      i++
      while (line[i] === ' ') i++
      if (i < line.length && line[i] !== delimiter) return null
      start = i + 1
    } else {
      const end = line.indexOf(delimiter, start)
      const value = line.slice(start, end < 0 ? line.length : end).trim()
      if (value.includes('"')) return null
      values.push(value)
      if (end < 0) break
      start = end + 1
    }
  }
  return values
}

const needFor = (text: string) => NEEDS.find(([, pattern]) => pattern.test(text.replaceAll('_', ' ')))?.[0]
const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase()

export function importCounts(guests: Guest[]) {
  return {
    families: new Set(guests.map(g => key(g.household)).filter(Boolean)).size,
    wheelchair: guests.filter(g => g.wheelchair).length,
    needs_accessible: guests.filter(g => g.needs_accessible).length,
    needs_warm: guests.filter(g => g.needs_warm).length,
    needs_draught_free: guests.filter(g => g.needs_draught_free).length,
    prefers_warm: guests.filter(g => g.prefers_warm).length,
  }
}

export type Import = {
  guests: Guest[]
  errors: string[]
  /** People already on the list, or repeated in the pasted text. */
  duplicates: number
  repeated: string[]
  /** Words in the needs column that match no need we know. */
  unknown: string[]
}

/** Read "Name, Family, needs" lines, or a table whose first row names its columns. */
export function parseGuests(text: string, existing: Guest[] = []): Import {
  const errors: string[] = []
  const seen = new Set(existing.map(g => key(g.name)))
  const repeated = new Set<string>()
  const unknown = new Set<string>()
  const guests: Guest[] = []
  let duplicates = 0

  const rows = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  let header: string[] | null = null
  let first = true
  let nameAt = 0
  let familyAt = 1
  for (const [index, line] of rows.entries()) {
    if (!line.trim()) continue
    const row = cells(line)
    const label = 'Row ' + (index + 1)
    if (!row) {
      errors.push(label + ' has invalid quotes. Keep each guest on one line and close quoted fields.')
      continue
    }
    if (first) {
      first = false
      if (row.some(c => NAME.test(c))) {
        header = row
        nameAt = row.findIndex(c => NAME.test(c))
        familyAt = row.findIndex(c => FAMILY.test(c))
        continue
      }
    }
    const name = row[nameAt]
    const household = row[familyAt] ?? ''
    if (!name) {
      errors.push(label + ' needs a guest name. Enter a name or remove the row.')
      continue
    }
    if (name.length > 80 || household.length > 80) {
      errors.push(label + ' has a name or family longer than 80 characters. Shorten it before importing.')
      continue
    }
    if (seen.has(key(name))) {
      duplicates++
      repeated.add(key(name))
    }
    seen.add(key(name))

    const needs: Partial<Record<Need, boolean>> = {}
    row.forEach((cell, i) => {
      if (i === nameAt || i === familyAt) return
      const column = header && needFor(header[i] ?? '')
      if (header && column) {
        if (YES.test(cell)) needs[column] = true
        else if (!NOTHING.test(cell)) errors.push(label + ' needs yes or no for ' + header[i] + '.')
        return
      }
      for (const part of cell.split(/[;,/+&]|\band\b/i)) {
        const word = part.trim()
        if (NOTHING.test(word)) continue
        // Negating a hazard expresses a positive seating requirement.
        if (/^no (?:draughts?|drafts?|steps?|stairs?)$/i.test(word)) {
          if (/draught|draft/i.test(word)) needs.needs_draught_free = true
          else needs.needs_accessible = true
          continue
        }
        if (/^no wheel[\s-]?chair(?: (?:needed|required))?$/i.test(word)) continue
        if (/\b(?:no|not|without|never|doesn't|don't|cannot|can't|or)\b/i.test(word)) {
          unknown.add(word)
          continue
        }
        const need = needFor(word)
        if (need) needs[need] = true
        else unknown.add(word)
      }
    })
    guests.push(newGuest(name, household, needs))
  }
  return { guests, errors, duplicates, repeated: [...repeated], unknown: [...unknown] }
}
