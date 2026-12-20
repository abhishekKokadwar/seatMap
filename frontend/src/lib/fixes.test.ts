import { describe, expect, it } from 'vitest'
import { newEvent, newGuest, type WeddingEvent } from './event'
import { applyFix } from './fixes'

const guest = (id: string) => ({ ...newGuest(id), id, needs_warm: true, needs_accessible: true })
const event = (): WeddingEvent => ({
  ...newEvent({ name: 'Test', date: '2026-12-20', venue: '' }, 20),
  guests: ['a', 'b', 'c'].map(guest),
  together: [['a', 'b'], ['b', 'c']],
  apart: [['a', 'c']],
  locks: { a: 'T01', b: 'T02' },
})

describe('applying a checked fix', () => {
  it('drops exactly the named rule', () => {
    expect(applyFix(event(), 'together:a:b').together).toEqual([['b', 'c']])
    expect(applyFix(event(), 'apart:a:c').apart).toEqual([])
  })

  it('unlocks one guest', () => {
    expect(applyFix(event(), 'lock:a').locks).toEqual({ b: 'T02' })
  })

  it('drops one need of one guest', () => {
    const fixed = applyFix(event(), 'need:b:warm')
    expect(fixed.guests.map((g) => g.needs_warm)).toEqual([true, false, true])
    expect(fixed.guests[1].needs_accessible).toBe(true)
    expect(applyFix(event(), 'need:a:accessible').guests[0].needs_accessible).toBe(false)
  })

  it('adds one seat or one wheelchair space to one table', () => {
    const e = event()
    const [first] = e.tables
    const seats = applyFix(e, `seats:${first.id}`).tables[0]
    expect(seats.seats).toBe(first.seats + 1)
    expect(applyFix(e, `spaces:${first.id}`).tables[0].wheelchair_spaces).toBe(first.wheelchair_spaces + 1)
    expect(applyFix(e, `seats:${first.id}`).tables.slice(1)).toEqual(e.tables.slice(1))
  })

  it('leaves the event alone for anything it does not know', () => {
    const e = event()
    expect(applyFix(e, 'weather:sunny')).toBe(e)
    expect(applyFix(e, 'need:a:moonlight')).toBe(e)
  })
})
