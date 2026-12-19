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

it('updates the overlay while editing and keeps the selection on return to seating', async () => {
  const user = userEvent.setup()
  function Editor() {
    const [event, update] = useState(newEvent({ name: 'Winter', date: '', venue: '' }, 20))
    return <HallStep event={event} update={update} nextHref="#guests" updateWithUndo={vi.fn()} />
  }
  render(<Editor />)
  const table = screen.getByRole('button', { name: /^T01:/ })
  await user.click(screen.getByRole('button', { name: 'Temperature' }))
  expect(table).toHaveTextContent('Neutral')
  await user.click(table)
  await user.click(screen.getByRole('switch', { name: /Warm/ }))
  expect(table).toHaveTextContent('Warm')
  await user.click(screen.getByRole('switch', { name: /Draughty/ }))
  expect(table).toHaveTextContent('Both')
  expect(screen.getByText('1 warm')).toBeVisible()
  expect(screen.getByText('1 draughty')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Accessibility' }))
  await user.click(screen.getByRole('switch', { name: /Step-free/ }))
  expect(table).toHaveTextContent('Steps')
  await user.click(screen.getByRole('button', { name: 'More: Wheelchair spaces at each' }))
  expect(table).toHaveAccessibleName(/Steps, wheelchair: 1 space/)
  await user.click(screen.getByRole('button', { name: 'Seating' }))
  expect(table).toHaveAttribute('aria-pressed', 'true')
  expect(table.querySelector('.chair.space')).toBeInTheDocument()
})
