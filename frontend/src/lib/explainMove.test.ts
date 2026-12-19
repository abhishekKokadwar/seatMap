import { expect, it } from 'vitest'
import { scenario } from '../demo/scenario'
import { diff } from './plan'
import { newEvent, newGuest, type WeddingEvent } from './event'
import { explainMove } from './explainMove'

const moved = { ...newGuest('Rohan'), id: 'r' }
const sister = { ...newGuest('Shanti'), id: 's' }
const arrival = { ...newGuest('Dadi'), id: 'd' }
const base = newEvent({ name: 'Wedding', date: '', venue: '' }, 20)
const before = { r: 'T01', s: 'T01' }
const after = { r: 'T02', s: 'T01', d: 'T01' }
const move = { id: 'r', from: 'T01', to: 'T02' }
const guests = [moved, sister, arrival]
const reason = (overrides: Partial<WeddingEvent>) =>
  explainMove({ ...base, guests, ...overrides }, before, after, move).join(' ')

it('explains a locked companion and counts ordinary seats separately', () => {
  const message = reason({
    tables: [{ ...base.tables[0], seats: 2, wheelchair_spaces: 1 }, base.tables[1]],
    together: [['s', 'd']], locks: { s: 'T01' },
  })
  expect(message).toContain('Dadi must sit with Shanti, who is locked to T01.')
  expect(message).toContain('3 ordinary seats. T01 has 2.')
})

it('does not treat a shared family name as a required pairing', () => {
  const message = reason({
    guests: guests.map(g => ({ ...g, household: 'Sharma' })),
    tables: [{ ...base.tables[0], seats: 2 }, base.tables[1]],
  })
  expect(message).toContain('Dadi is newly seated')
  expect(message).not.toContain('must sit')
})

it('uses the current wheelchair requirement even with spare ordinary seats', () => {
  const message = reason({
    guests: guests.map(g => ({ ...g, wheelchair: g.id !== 's' })),
    tables: base.tables.map(t => ({ ...t, wheelchair_spaces: 1 })),
  })
  expect(message).toContain('2 wheelchair spaces. T01 has 1.')
})

it('handles a removed table and a zero-space table', () => {
  expect(reason({ tables: base.tables.slice(1) })).toContain('no longer in the hall')
  expect(reason({ guests: [{ ...moved, wheelchair: true }, sister, arrival] })).toContain('no wheelchair spaces')
})

it('distinguishes mandatory needs from preferences', () => {
  const message = reason({
    guests: [{ ...moved, needs_warm: true, needs_accessible: true, needs_draught_free: true }, sister, arrival],
    tables: [{ ...base.tables[0], accessible: false, draughty: true }, { ...base.tables[1], warm: true }],
  })
  expect(message).toMatch(/warmth.*draught.*step-free/)
  expect(reason({ guests: [{ ...moved, prefers_warm: true }, sister, arrival] })).toContain('no hard rule')
})

it('uses IDs for locks and both directions of pair rules', () => {
  expect(reason({ locks: { r: 'T02' } })).toContain('lock requires Rohan')
  expect(reason({ apart: [['s', 'r']] })).toContain('apart from Shanti')
  const group = { ...base, guests, together: [['r', 's'] as [string, string]] }
  expect(explainMove(group, before, { ...after, s: 'T02' }, move)[0]).toContain('must sit with Shanti')
})

it('rejects stale routes and arrivals', () => {
  expect(explainMove({ ...base, guests }, before, before, move)).toEqual([])
  expect(explainMove({ ...base, guests }, {}, after, move)).toEqual([])
})

it('explains the actual 396-to-400 solver fixture using its companion rule', () => {
  const { v1, v2, tables, guests, blocked_request } = scenario
  const [change] = diff(v1.assignment, v2.assignment).moved
  const message = explainMove({
    guests: guests.filter(g => g.id !== blocked_request),
    tables, together: [['n1', 'g032']], locks: { g032: 'T03' }, apart: [['g012', 'g016']],
  }, v1.assignment, v2.assignment, change).join(' ')
  expect(message).toContain('Savitri Sharma (Dadi) must sit with Shanti Sharma, who is locked to T03.')
  expect(message).toContain('Keeping Rohan Verma at T03 would require 10 ordinary seats. T03 has 9.')
})
