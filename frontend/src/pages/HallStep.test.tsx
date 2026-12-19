import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, it, vi } from 'vitest'
import { newEvent, newGuest, sameSolverInput, type WeddingEvent } from '../lib/event'
import { HallStep } from './HallStep'

vi.mock('../lib/hallWidth', () => ({ useHallWidth: () => [vi.fn(), 1000] }))

it('moves a table with the keyboard without changing solver inputs or assignments', async () => {
  const guest = newGuest('Shanti')
  const original: WeddingEvent = {
    ...newEvent({ name: 'Wedding', date: '', venue: '' }, 20),
    guests: [guest], locks: { [guest.id]: 'T01' },
    seating: { assignment: { [guest.id]: 'T01' }, status: 'feasible', stale: false, seconds: 1 },
  }
  let saved = original
  function Editor() {
    const [event, update] = useState(original)
    return <HallStep event={event} update={update} nextHref="#guests" updateWithUndo={(_, change) => {
      saved = change(event)
      update(saved)
    }} />
  }
  const user = userEvent.setup()
  render(<Editor />)
  await user.click(screen.getByRole('button', { name: 'Move tables' }))
  const table = screen.getByRole('button', { name: /T01:/ })
  table.focus()
  await user.keyboard('{ArrowRight}')
  expect(saved.hall.positions?.T01).toBeDefined()
  expect(sameSolverInput(original, saved)).toBe(true)
  expect(saved.seating).toBe(original.seating)
  await user.click(screen.getByRole('button', { name: 'Done moving' }))
  await user.click(screen.getByRole('button', { name: /T01:/ }))
  expect(screen.getByRole('heading', { name: 'Table T01' })).toBeVisible()
})
