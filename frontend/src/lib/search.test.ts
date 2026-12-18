import { it, expect } from 'vitest'
import { searchGuests } from './search'

const guests = [{ name: 'Kamla Mehta (Nani)' }, { name: 'Kamla' }, { name: 'Neel', household: 'Mehta' }]
it.each(['Kamlla', 'Kmla', 'Kamlaa', 'Kamal', 'Kamle'])('forgives a typo in %s', q => {
  expect(searchGuests(q, guests)).toContain(guests[0])
})
it('ranks exact names first, normalizes whitespace and avoids guessing short queries', () => {
  expect(searchGuests(' kamla ', guests)[0]).toBe(guests[1])
  expect(searchGuests('KAMLA   Mehta', guests)).toEqual([guests[0]])
  expect(searchGuests('Nanni', guests)).toEqual([guests[0]])
  expect(searchGuests('Mehta', guests)).toContain(guests[2])
  expect(searchGuests('Kma', guests)).toEqual([])
})
