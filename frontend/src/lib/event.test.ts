import { describe, expect, it } from 'vitest'
import { minimumTableCount, sameSolverInput, setTableLock, solverInput, newEvent, newGuest, places, removeGuest, resizeTables, ruleProblem, setPlaces, wishes, type WeddingEvent } from './event'
import { sampleEvent } from './sample'

const guest = (id: string, household = '', needs = {}) => ({ ...newGuest(id, household, needs), id })
const event = (change: Partial<WeddingEvent> = {}): WeddingEvent => ({
  ...newEvent({ name: 'Test', date: '2026-12-20', venue: '' }),
  guests: ['a', 'b', 'c', 'd'].map((id) => guest(id)),
  ...change,
})

describe('newEvent', () => {
  it.each([
    [1, 1],
    [95, 10],
    [101, 11],
    [5000, 100],
  ])('prepares tables of ten for %i guests', (guests, tables) => {
    expect(newEvent({ name: 'x', date: '2026-12-20', venue: '' }, guests).tables).toHaveLength(tables)
  })
})

describe('resizeTables', () => {
  it('keeps existing tables and their settings', () => {
    const tables = resizeTables([], 3).map((t) => ({ ...t, warm: true, seats: 8 }))
    const more = resizeTables(tables, 5)
    expect(more.slice(0, 3)).toEqual(tables)
    expect(more[4]).toMatchObject({ id: 'T05', seats: 8, warm: false })
    expect(resizeTables(tables, 2)).toEqual(tables.slice(0, 2))
  })

  it('never reuses an id after a table in the middle was removed', () => {
    const [first, , third] = resizeTables([], 3)
    expect(resizeTables([first, third], 3).map((t) => t.id)).toEqual(['T01', 'T03', 'T04'])
  })
})

it('gives every table the same places, counting wheelchair spaces', () => {
  const [a, b] = resizeTables([], 2)
  const next = setPlaces([{ ...a, wheelchair_spaces: 2 }, b], 8)
  expect(next.map((t) => [t.seats, t.wheelchair_spaces])).toEqual([[6, 2], [8, 0]])
  expect(places(next)).toBe(16)
})

describe('ruleProblem', () => {
  const rules = event({ together: [['a', 'b'], ['b', 'c']], apart: [['c', 'd']] })
  it.each([
    ['together', 'a', 'a', /two different/],
    ['together', 'b', 'a', /already on the list/],
    ['apart', 'a', 'c', /already keep these two together/],
    ['together', 'd', 'a', /must be kept apart/],
    ['together', 'a', 'c', null],
    ['apart', 'a', 'd', null],
  ] as const)('%s %s and %s', (kind, a, b, problem) => {
    const found = ruleProblem(rules, kind, [a, b])
    if (problem) expect(found).toMatch(problem)
    else expect(found).toBeNull()
  })
})

it('removing a guest also removes their rules, which the solver would reject', () => {
  const after = removeGuest(event({ together: [['a', 'b']], apart: [['b', 'c'], ['c', 'd']] }), 'b')
  expect(after.guests.map((g) => g.id)).toEqual(['a', 'c', 'd'])
  expect([after.together, after.apart]).toEqual([[], [['c', 'd']]])
})

it('counts whole families and warm wishes', () => {
  const tables = resizeTables([], 2).map((t) => ({ ...t, warm: t.id === 'T01' }))
  const guests = [guest('a', 'X', { prefers_warm: true }), guest('b', 'X'), guest('c', 'Y', { prefers_warm: true }), guest('d', 'Y'), guest('e', 'Z')]
  expect(wishes(event({ tables, guests }), { a: 'T01', b: 'T01', c: 'T02', d: 'T01', e: 'T02' })).toEqual({
    likeWarm: 2,
    gotWarm: 1,
    families: 2, // Z is one person
    familiesTogether: 1,
  })
})

it('the sample wedding has 396 guests, 4 spare places and unique family names', () => {
  const sample = sampleEvent()
  expect([sample.guests.length, places(sample.tables)]).toEqual([396, 400])
  expect(new Set(sample.guests.map((g) => g.household)).size).toBe(99)
})

describe('table locks', () => {
  it('reads older events and marks a changed lock as a solver input change', () => {
    const original = event()
    expect(solverInput(original).locks).toEqual({})
    const locked = setTableLock(original, 'a', 'T09')
    expect(sameSolverInput(original, locked)).toBe(false)
    expect(solverInput(locked).locks).toEqual({ a: 'T09' })
    const moved = setTableLock(locked, 'a', 'T02')
    expect(solverInput(moved).locks).toEqual({ a: 'T02' })
    expect(minimumTableCount(locked)).toBe(9)
    expect(minimumTableCount(moved)).toBe(2)
    expect(minimumTableCount(setTableLock(moved, 'a', null))).toBe(1)
  })

  it('removes only the deleted guest lock', () => {
    const original = event({ locks: { a: 'T08', b: 'T03' } })
    const next = removeGuest(original, 'a')
    expect(solverInput(next).locks).toEqual({ b: 'T03' })
    expect(minimumTableCount(next)).toBe(3)
  })
})
