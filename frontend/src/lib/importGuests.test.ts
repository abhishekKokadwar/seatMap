import { describe, expect, it } from 'vitest'
import { parseGuests } from './importGuests'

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
