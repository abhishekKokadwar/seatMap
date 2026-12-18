import { describe, expect, it } from 'vitest'
import { remainingPlaces, countSeated, diff, filterTables, findGuests, rosterCsv, summary } from './plan'
import { scenario } from '../demo/scenario'
import type { Assignment, Guest } from './event'

const occupancy = (assignment: Assignment) => {
  const counts: Record<string, number> = {}
  for (const table of Object.values(assignment)) counts[table] = (counts[table] ?? 0) + 1
  return counts
}

const guest = (id: string, name: string) => ({ id, name }) as Guest

describe('table filters', () => {
  const tables = [
    { id: 'T01', warm: true, seats: 1, wheelchair_spaces: 1, draughty: false, accessible: true },
    { id: 'T02', warm: true, seats: 1, wheelchair_spaces: 1, draughty: false, accessible: true },
    { id: 'T03', warm: false, seats: 1, wheelchair_spaces: 0, draughty: false, accessible: true },
    { id: 'T04', warm: true, seats: 1, wheelchair_spaces: 0, draughty: false, accessible: true },
  ]
  const counts = countSeated(
    [{ id: 'wheelchair', wheelchair: true }, { id: 'ordinary', wheelchair: false }, { id: 'waiting', wheelchair: false }],
    { wheelchair: 'T01', ordinary: 'T02' },
  )

  it('counts regular seats and wheelchair spaces separately', () => {
    expect(filterTables(tables, counts, new Set(['openSeats']))).toEqual(new Set(['T01', 'T03', 'T04']))
    expect(filterTables(tables, counts, new Set(['wheelchair']))).toEqual(new Set(['T02']))
  })

  it('requires every active filter and supports no matches', () => {
    expect(filterTables(tables, counts, new Set(['openSeats', 'warm']))).toEqual(new Set(['T01', 'T04']))
    expect(filterTables(tables, counts, new Set(['openSeats', 'wheelchair']))).toEqual(new Set())
    expect(filterTables(tables, counts, new Set())).toEqual(new Set(tables.map((table) => table.id)))
  })
})

describe('diff', () => {
  it('separates new arrivals from guests who change tables', () => {
    const d = diff({ a: 'T1', b: 'T1', c: 'T2' }, { a: 'T1', b: 'T2', d: 'T2' })
    expect(d).toEqual({ added: ['d'], moved: [{ id: 'b', from: 'T1', to: 'T2' }], removed: ['c'] })
  })

  it('finds exactly the demo hero moment between v1 and v2', () => {
    const d = diff(scenario.v1.assignment, scenario.v2.assignment)
    expect(summary(d)).toBe('4 added · 1 existing guest moved')
    expect(d.moved).toEqual([{ id: expect.any(String), from: 'T03', to: 'T12' }])
    expect(d.added.sort()).toEqual([...scenario.late_rsvp].sort())
  })
})

describe('summary', () => {
  it('pluralises and mentions removals only when there are some', () => {
    expect(summary({ added: [], moved: [], removed: [] })).toBe('0 added · 0 existing guests moved')
    expect(summary({ added: ['a'], moved: [], removed: ['b'] })).toBe(
      '1 added · 0 existing guests moved · 1 removed',
    )
  })
})

describe('demo scenario', () => {
  it('v1 seats 396 guests and leaves exactly 4 free places', () => {
    const counts = occupancy(scenario.v1.assignment)
    const capacity = scenario.tables.reduce((n, t) => n + t.seats + t.wheelchair_spaces, 0)
    const seated = Object.values(counts).reduce((n, c) => n + c, 0)
    expect([seated, capacity - seated]).toEqual([396, 4])
  })

  it('never puts more guests at a table than it holds', () => {
    for (const plan of [scenario.v1, scenario.v2]) {
      const counts = occupancy(plan.assignment)
      for (const t of scenario.tables) {
        expect(counts[t.id] ?? 0).toBeLessThanOrEqual(t.seats + t.wheelchair_spaces)
      }
    }
  })
})

describe('rosterCsv', () => {
  it('keeps both guests when names and tables coincide', () => {
    const guests = [guest('a', 'Maya Shah'), guest('b', 'Maya Shah')]
    expect(rosterCsv({ a: 'T01', b: 'T01' }, guests)).toBe(
      'Guest,Table\nMaya Shah,T01\nMaya Shah,T01\n',
    )
  })

  it.each(['v1', 'v2'] as const)('exports each seated guest ID exactly once for %s', (version) => {
    const assignment = scenario[version].assignment
    // Use IDs as display names in this fixture so duplicate names cannot conceal a missing guest.
    const guests = scenario.guests.map(({ id }) => ({ id, name: id }))
    const rows = rosterCsv(assignment, guests).trimEnd().split('\n').slice(1)
    const expected = Object.entries(assignment).map(([id, table]) => `${id},${table}`)
    expect(rows.toSorted()).toEqual(expected.toSorted())
  })

  it('sorts by name and escapes commas and quotes', () => {
    const guests = [guest('a', 'Zoya'), guest('b', 'Raj "RJ", Mehta'), guest('c', 'Unseated')]
    expect(rosterCsv({ a: 'T2', b: 'T1' }, guests)).toBe(
      'Guest,Table\n"Raj ""RJ"", Mehta",T1\nZoya,T2\n',
    )
  })
})

describe('findGuests', () => {
  it('matches case-insensitively and only returns seated guests', () => {
    const guests = [guest('a', 'Kamla Mehta (Nani)'), guest('b', 'Nanita Rao')]
    expect(findGuests('NANI', guests, { a: 'T05' })).toEqual([{ guest: guests[0], table: 'T05' }])
    expect(findGuests('   ', guests, { a: 'T05' })).toEqual([])
  })
})

describe('late RSVP capacity', () => {
  const tables = [{ seats: 1, wheelchair_spaces: 1 }, { seats: 1, wheelchair_spaces: 0 }]
  it.each([
    [0, 0, 2, 1],
    [2, 1, 0, 0],
    [0, 2, 2, -1],
    [3, 0, -1, 1],
  ])('counts %i ordinary and %i wheelchair guests separately', (ordinary, wheelchair, seats, spaces) => {
    const guests = Array.from({ length: ordinary + wheelchair }, (_, index) => ({ wheelchair: index < wheelchair }))
    expect(remainingPlaces(tables, guests)).toEqual({ seats, spaces })
  })
})
