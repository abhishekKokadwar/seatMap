import { expect, it } from 'vitest'
import { parseGuests } from './importGuests'
import { toLines } from './readList'

const none = { wheelchair: false, needs_accessible: false, needs_draught_free: false, needs_warm: false, prefers_warm: false }

it('turns what Claude read into lines the import preview reads back exactly', () => {
  const read = [
    { ...none, name: 'Kamla Mehta', household: 'Mehta', needs_draught_free: true },
    { ...none, name: 'Harish Kapoor', household: 'Kapoor', wheelchair: true, prefers_warm: true },
    { ...none, name: 'Ravi "Bunty" Iyer, Jr', household: '', needs_accessible: true, needs_warm: true },
  ]
  const { guests, unknown, duplicates } = parseGuests(toLines(read))
  expect(unknown).toEqual([])
  expect(duplicates).toBe(0)
  expect(guests).toEqual(read.map(g => ({ ...g, id: expect.any(String) })))
})

it('keeps separate identities when two extracted names and families are identical', () => {
  const guest = { ...none, name: 'Raj Mehta', household: 'Mehta' }
  const result = parseGuests(toLines([guest, { ...guest, wheelchair: true }]))
  expect(result.duplicates).toBe(1)
  expect(result.guests.map(g => g.wheelchair)).toEqual([false, true])
  expect(new Set(result.guests.map(g => g.id)).size).toBe(2)
})
