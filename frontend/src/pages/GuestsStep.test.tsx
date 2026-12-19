import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { newEvent, newGuest } from '../lib/event'
import { GuestsStep } from './GuestsStep'

it('keeps descriptive controls and a live result count on guest cards', async () => {
  const event = newEvent({ name: 'Test', date: '', venue: '' })
  const guests = [newGuest('Kamla Mehta'), newGuest('Raj Shah')]
  render(<GuestsStep event={{ ...event, guests }} update={vi.fn()} updateWithUndo={vi.fn()} nextHref="#rules" />)
  await userEvent.type(screen.getByLabelText('Search guests'), 'Kamlla')
  expect(screen.getByRole('status')).toHaveTextContent('1 of 2 guests shown')
  const card = within(screen.getByRole('list', { name: 'Guests' }))
  expect(card.getByRole('button', { name: 'Wheelchair: Kamla Mehta' })).toHaveTextContent('Wheelchair')
  expect(card.getByRole('button', { name: 'Remove Kamla Mehta' })).toHaveTextContent('Remove')
})

it('recovers from empty results and explains an empty name on blur', async () => {
  const event = newEvent({ name: 'Test', date: '', venue: '' })
  render(<GuestsStep event={{ ...event, guests: [newGuest('Meera')] }} update={vi.fn()} updateWithUndo={vi.fn()} nextHref="#rules" />)
  const user = userEvent.setup()
  const name = screen.getByLabelText('Guest name')
  await user.click(name)
  await user.tab()
  expect(name).toHaveAttribute('aria-invalid', 'true')
  await user.type(name, 'Lata')
  expect(name).toHaveAttribute('aria-invalid', 'false')
  await user.type(screen.getByLabelText('Search guests'), 'nobody')
  await user.click(screen.getByRole('button', { name: 'Show all guests' }))
  expect(screen.getByDisplayValue('Meera')).toBeVisible()
})
