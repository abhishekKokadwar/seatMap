import { expect, it } from 'vitest'
import { newGuest, resizeTables } from './event'
import { capacityFix } from './recovery'

const table = { ...resizeTables([], 1)[0], seats: 1, accessible: true }
const guest = newGuest('Asha')
const wheel = newGuest('Harish', '', { wheelchair: true })

it('counts regular seats and wheelchair spaces separately', () => {
  const tables = [table]
  expect(capacityFix({ guests: [guest], tables })).toBeNull()
  expect(capacityFix({ guests: [wheel], tables })).toMatchObject({ spaces: 1, seats: 0 })
  expect(capacityFix({ guests: [wheel, guest, guest], tables })).toMatchObject({ spaces: 1, seats: 1 })
  expect(capacityFix({ guests: [guest, guest], tables })).toMatchObject({ spaces: 0, seats: 1 })
})

it('never offers a step-only table, a full table or a fifth wheelchair space', () => {
  for (const t of [{ ...table, accessible: false }, { ...table, seats: 20 }, { ...table, wheelchair_spaces: 4 }]) {
    expect(capacityFix({ guests: Array(t.wheelchair_spaces + 1).fill(wheel), tables: [t] })).toBeNull()
  }
})
