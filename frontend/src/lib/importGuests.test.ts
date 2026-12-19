import { describe, expect, it } from 'vitest'
import { importCounts, parseGuests } from './importGuests'

const read = (text: string) =>
  parseGuests(text).guests.map((g) => [
    g.name,
    g.household,
    Object.entries(g).filter(([, on]) => on === true).map(([need]) => need).join(' '),
  ])

describe('parseGuests', () => {
  it('reads name, family and needs from plain lines', () => {
    expect(read('Kamla Mehta, Mehta, no draught\r\n\r\nRaj\nHarish, Kapoor, wheelchair, likes warmth; step-free')).toEqual([
      ['Kamla Mehta', 'Mehta', 'needs_draught_free'],
      ['Raj', '', ''],
      ['Harish', 'Kapoor', 'wheelchair needs_accessible prefers_warm'],
    ])
  })

  it('tells "must be warm" from "likes warmth"', () => {
    expect(read('A, X, warm\nB, X, prefers being warm')).toEqual([
      ['A', 'X', 'needs_warm'],
      ['B', 'X', 'prefers_warm'],
    ])
  })

  it('reads a table copied from Excel, in any column order', () => {
    expect(read('Family\tName\tWheelchair\tNotes\nRao\tNanita Rao\tYes\tnone\nRao\tDev Rao\tno\tno draught')).toEqual([
      ['Nanita Rao', 'Rao', 'wheelchair'],
      ['Dev Rao', 'Rao', 'needs_draught_free'],
    ])
  })

  it('reads quoted CSV cells and a byte order mark', () => {
    expect(read('\uFEFFname,family\n"Mehta, Raj ""RJ""",Mehta')).toEqual([['Mehta, Raj "RJ"', 'Mehta', '']])
  })

  it('retains people already listed and reports words it does not know', () => {
    const { guests: existing } = parseGuests('Raj, Mehta')
    const found = parseGuests('raj, mehta\nAsha, Mehta, vegan\nAsha, Mehta, wheelchair', existing)
    expect(found.guests.map((g) => g.name)).toEqual(['raj', 'Asha', 'Asha'])
    expect(found.guests[1].id).not.toEqual(found.guests[2].id)
    expect(found.guests.map(g => g.wheelchair)).toEqual([false, false, true])
    expect([found.duplicates, found.unknown]).toEqual([2, ['vegan']])
  })
})

it('reports physical line numbers instead of dropping unnamed guests or cutting off long names', () => {
  const result = parseGuests('Name,Family\n\n,Patel\nRaj,Mehta\n' + 'a'.repeat(81))
  expect(result.errors).toEqual([expect.stringContaining('Row 3 needs a guest name'), expect.stringContaining('Row 5')])
  expect(result.guests.map(g => g.name)).toEqual(['Raj'])
})

it('handles combined requirements, negation and preferences independently', () => {
  const result = parseGuests('Name,Family,Needs\nMeera,Shah,no wheelchair and no draught\nArun,Shah,step-free and warm\nDev,,no stairs & likes warmth')
  expect(result.guests[0]).toMatchObject({ wheelchair: false, needs_draught_free: true })
  expect(result.guests[1]).toMatchObject({ needs_accessible: true, needs_warm: true })
  expect(result.unknown).toEqual([])
  expect(importCounts(result.guests)).toEqual({
    families: 1, wheelchair: 0, needs_accessible: 2, needs_warm: 1, needs_draught_free: 1, prefers_warm: 1,
  })
})

it('flags malformed CSV, invalid dedicated columns and ambiguous needs', () => {
  const result = parseGuests('Name,Wheelchair,Notes\n"Patel, Dev,yes,warm\nRaj,maybe,not warm\nLee,no,wheelchair or step-free')
  expect(result.errors).toEqual([expect.stringContaining('Row 2'), expect.stringContaining('Row 3')])
  expect(result.unknown).toEqual(['not warm', 'wheelchair or step-free'])
  expect(result.guests.every(g => !g.wheelchair && !g.needs_warm)).toBe(true)
})
