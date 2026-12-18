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
  expect(guests.map(({ id: _, ...g }) => g)).toEqual(read)
})
