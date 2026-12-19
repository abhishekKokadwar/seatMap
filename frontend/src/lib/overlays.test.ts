import { expect, it } from 'vitest'
import { newEvent } from './event'
import { accessLabel, hallTotals } from './overlays'

const table = newEvent({ name: 'Winter', date: '', venue: '' }).tables[0]

it('counts independent traits including a warm table near a draught', () => {
  expect(hallTotals([table, { ...table, warm: true, draughty: true },
    { ...table, accessible: false, wheelchair_spaces: 2, warm: true }])).toEqual({
    warm: 2, draughty: 1, neutral: 1, stepFree: 2, spaces: 2,
  })
})

it('distinguishes routes from reserved spaces and handles unknown occupancy', () => {
  const two = { ...table, wheelchair_spaces: 2 }
  expect(accessLabel(table, 0)).toBe('Step-free')
  expect(accessLabel({ ...table, accessible: false }, 0)).toBe('Steps')
  expect(accessLabel(two, null)).toBe('2 spaces')
  expect(accessLabel(two, 1)).toBe('1 free')
  expect(accessLabel(two, 2)).toBe('0 free')
  expect(accessLabel(two, 3)).toBe('0 free')
})
