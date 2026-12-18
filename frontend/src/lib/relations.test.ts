import { describe, expect, it } from 'vitest'
import { newEvent, newGuest, relationProblem, removeGuest, sameSolverInput, solverInput, type WeddingEvent } from './event'

const guest = (id: string) => ({ ...newGuest(id), id })
const event = (change: Partial<WeddingEvent> = {}): WeddingEvent => ({
  ...newEvent({ name: 'Test', date: '2026-12-20', venue: '' }),
  guests: ['a', 'b', 'c'].map(guest),
  ...change,
})

describe('relations', () => {
  it('are sent to the solver and make an old seating out of date', () => {
    const before = event()
    expect(solverInput(before).relations).toEqual([])
    const after = { ...before, relations: [{ a: 'a', b: 'b', kind: 'close' as const }] }
    expect(solverInput(after).relations).toEqual([{ a: 'a', b: 'b', kind: 'close' }])
    expect(sameSolverInput(before, after)).toBe(false)
  })

  it('reject a guest paired with themselves and repeats in either order', () => {
    const e = event({ relations: [{ a: 'a', b: 'b', kind: 'knows' }] })
    expect(relationProblem(e, 'knows', 'a', 'a')).toMatch(/two different/)
    expect(relationProblem(e, 'knows', 'b', 'a')).toMatch(/already/)
    expect(relationProblem(e, 'close', 'b', 'a')).toBeNull()
  })

  it('go when a guest is removed', () => {
    const e = event({ relations: [{ a: 'a', b: 'b', kind: 'knows' }, { a: 'b', b: 'c', kind: 'avoid' }] })
    expect(removeGuest(e, 'a').relations).toEqual([{ a: 'b', b: 'c', kind: 'avoid' }])
  })
})
