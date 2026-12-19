import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { newEvent, newGuest } from '../lib/event'
import { usePublication } from '../lib/usePublication'
import { SeatingStep } from './SeatingStep'

vi.mock('../lib/usePublication', () => ({
  usePublication: vi.fn(() => ({ plan: null, confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn() })),
}))

vi.mock('../lib/hallWidth', () => ({ useHallWidth: () => [vi.fn(), 1000] }))

it('follows the selected guest across plans and clears the highlight for an unseated guest', async () => {
  const user = userEvent.setup()
  const maya = newGuest('Maya Shah')
  const isha = newGuest('Isha Patel')
  const event = { ...newEvent({ name: 'Wedding', date: '', venue: '' }), guests: [maya, isha] }
  const props = { eventId: 'event', savedRev: 1, run: { state: 'idle' } as const, generate: vi.fn(), update: vi.fn(), base: '' }
  const withMayaAt = (table: string) => (
    <SeatingStep {...props} event={{
      ...event,
      seating: { assignment: { [maya.id]: table }, seconds: 0, stale: true, status: 'feasible' },
    }} />
  )
  const { rerender } = render(withMayaAt('T04'))
  const search = screen.getByRole('combobox', { name: 'Guest name' })
  expect(search.closest('.seat-details')).toBeNull()
  await user.type(search, 'maya{Enter}')
  await user.tab()
  expect(screen.getByRole('button', { name: /^T04:.*searched guest sits here/ })).toHaveClass('located')
  expect(within(screen.getByRole('list', { name: 'Guests at T04' })).getByText('Maya Shah').closest('li')).toHaveClass('found')

  rerender(withMayaAt('T07'))
  expect(screen.getByRole('button', { name: /^T07:.*searched guest sits here/ })).toHaveClass('located')
  expect(screen.getByRole('list', { name: 'Guests at T07' })).toHaveTextContent('Maya Shah')
  expect(screen.queryByRole('list', { name: 'Guests at T04' })).toBeNull()

  await user.clear(search)
  await user.type(search, 'isha{Enter}')
  expect(screen.getByText(/No table in this plan/)).toBeVisible()
  expect(screen.queryByRole('button', { name: /searched guest sits here/ })).toBeNull()
  expect(screen.queryByRole('list', { name: /^Guests at T/ })).toBeNull()
})

it('shows a departed guest in the published roster and keeps that table highlighted in preview', async () => {
  const user = userEvent.setup()
  const event = newEvent({ name: 'Wedding', date: '', venue: '' })
  const guest = newGuest('Maya Shah')
  vi.mocked(usePublication).mockReturnValue({
    plan: { version: 1, guests: [guest], assignment: { [guest.id]: 'T04' } },
    confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  render(<SeatingStep eventId="event" savedRev={2} base="" run={{ state: 'idle' }} generate={vi.fn()} update={vi.fn()}
    event={{ ...event, guests: [newGuest('Isha Patel')], seating: {
      assignment: {}, baseVersion: 1, seconds: 0, stale: false, status: 'feasible',
    } }} />)
  await user.click(screen.getByRole('button', { name: 'Show changes only' }))
  expect(screen.getByRole('button', { name: /^T04:/ })).not.toHaveClass('dimmed')
  expect(screen.getByRole('button', { name: /^T01:/ })).toHaveClass('dimmed')
  await user.click(screen.getByRole('button', { name: /Maya Shah.*Departed from T04/ }))
  const table = screen.getByRole('button', { name: /^T04:.*in selected change/ })
  expect(table).toHaveClass('inspected')
  expect(screen.queryByRole('list', { name: 'Guests at T04' })).toBeNull()
  await user.click(screen.getByRole('radio', { name: 'Published' }))
  expect(table).toHaveClass('inspected', 'selected')
  expect(screen.getByRole('list', { name: 'Guests at T04' })).toHaveTextContent('Maya Shah')
})

it.each([true, false, undefined])('uses the published wheelchair flag %s independently of edits', async (wheelchair) => {
  const user = userEvent.setup()
  const event = newEvent({ name: 'Wedding', date: '', venue: '' })
  const guest = { ...newGuest('Maya Shah'), wheelchair: !wheelchair }
  const assignment = { [guest.id]: 'T01' }
  vi.mocked(usePublication).mockReturnValue({
    plan: { version: 1, guests: [{ id: guest.id, name: guest.name, wheelchair }], assignment },
    confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  render(<SeatingStep eventId="event" savedRev={2} base="" run={{ state: 'idle' }} generate={vi.fn()} update={vi.fn()}
    event={{ ...event, tables: [{ ...event.tables[0], seats: 1, wheelchair_spaces: 1 }], guests: [guest],
      seating: { assignment, baseVersion: 1, seconds: 0, stale: false, status: 'feasible' },
    }} />)
  const spaces = screen.getByRole('button', { name: 'Wheelchair space available' })
  const seats = screen.getByRole('button', { name: 'Open seats' })
  const table = screen.getByRole('button', { name: /^T01:/ })
  await user.click(spaces)
  expect(spaces).toHaveAttribute('aria-pressed', 'true')
  expect(spaces.querySelector('svg')).toBeInTheDocument()
  expect(table.classList.contains('dimmed')).toBe(guest.wheelchair)
  await user.click(screen.getByRole('button', { name: 'Accessibility' }))
  expect(table).toHaveTextContent(guest.wheelchair ? '0 free' : '1 free')
  await user.click(screen.getByRole('radio', { name: 'Published' }))
  expect(table).toHaveTextContent(wheelchair === undefined ? '1 space' : wheelchair ? '0 free' : '1 free')
  if (wheelchair === undefined) {
    expect(spaces).toBeDisabled()
    expect(seats).toBeDisabled()
    expect(table).not.toHaveClass('dimmed')
    expect(screen.getByText(/older plan/)).toBeVisible()
    await user.click(screen.getByRole('radio', { name: 'Preview' }))
    expect(spaces).toHaveAttribute('aria-pressed', 'true')
    return
  }
  expect(table.classList.contains('dimmed')).toBe(wheelchair)
  await user.click(spaces)
  await user.click(seats)
  expect(table.classList.contains('dimmed')).toBe(!wheelchair)
})

it('keeps the published version visible while a replan runs and offers retry on failure', async () => {
  const guest = newGuest('Maya')
  const event = { ...newEvent({ name: 'Wedding', date: '', venue: '' }), guests: [guest] }
  const generate = vi.fn()
  const props = { event, eventId: 'event', savedRev: 1, generate, update: vi.fn(), base: '' }
  vi.mocked(usePublication).mockReturnValue({
    plan: { version: 4, guests: [guest], assignment: { [guest.id]: 'T01' } },
    confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  const { rerender } = render(<SeatingStep {...props} run={{ state: 'idle' }} />)
  const live = screen.getByRole('region', { name: 'Published plan' })
  expect(live).toHaveTextContent('Published v4')
  expect(screen.getByRole('button', { name: 'Replan & Compare' }).closest('footer')).toHaveClass('review-actions')
  await userEvent.click(screen.getByRole('button', { name: 'Replan & Compare' }))
  expect(generate).toHaveBeenCalledWith(4)
  rerender(<SeatingStep {...props} run={{ state: 'solving', started: Date.now() }} />)
  expect(screen.getByRole('button', { name: 'Late RSVP' })).toBeDisabled()
  rerender(<SeatingStep {...props} run={{ state: 'failed', message: 'Timed out' }} />)
  expect(live).toHaveTextContent('Published v4')
  expect(screen.getByRole('button', { name: 'Retry replan' })).toBeEnabled()
})

it('keeps the publish button disabled and identifies an in-flight update', () => {
  const guest = newGuest('Maya')
  vi.mocked(usePublication).mockReturnValue({
    plan: null, confirmed: null, publishing: true, loading: true, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  render(<SeatingStep eventId="event" savedRev={1} base="" run={{ state: 'idle' }} generate={vi.fn()} update={vi.fn()}
    event={{ ...newEvent({ name: 'Wedding', date: '', venue: '' }), guests: [guest], seating: {
      assignment: { [guest.id]: 'T01' }, seconds: 1, stale: false, status: 'feasible',
    } }} />)
  const action = screen.getByRole('button', { name: /Publishing/ })
  expect(action).toBeDisabled()
  expect(action).toHaveAccessibleDescription('Updating the live roster...')
})

it.each([true, false])('explains a move without assuming it was unique (minimum proven %s)', async proven => {
  const event = newEvent({ name: 'Wedding', date: '', venue: '' }, 20)
  const maya = newGuest('Maya')
  const raj = newGuest('Raj')
  const plan = { version: 1, guests: [maya], assignment: { [maya.id]: 'T01' } }
  vi.mocked(usePublication).mockReturnValue({
    plan, confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  const user = userEvent.setup()
  render(<SeatingStep eventId="event" savedRev={1} base="" run={{ state: 'idle' }} generate={vi.fn()} update={vi.fn()}
    event={{ ...event, guests: [maya, raj], apart: [[maya.id, raj.id]], seating: {
      assignment: { [maya.id]: 'T02', [raj.id]: 'T01' }, baseVersion: 1, moves: 1, minimumMovesProven: proven,
      seconds: 1, stale: false, status: 'feasible',
    } }} />)
  await user.click(screen.getByRole('button', { name: /Maya.*Why/ }))
  const reason = screen.getByRole('region', { name: 'Why this move?' })
  expect(document.querySelectorAll('.guest-traveler')).toHaveLength(1)
  expect(reason).toHaveTextContent('Maya must sit apart from Raj')
  expect(reason.textContent?.includes('At least one guest')).toBe(proven)
  await user.click(screen.getByRole('button', { name: 'Back to changes' }))
  expect(reason).not.toBeInTheDocument()
  expect(document.querySelector('.guest-traveler')).toBeNull()
  await user.click(screen.getByRole('button', { name: /Raj.*Added/ }))
  expect(screen.queryByText('Why this move?')).toBeNull()
})

it('animates only the inspected guest when several guests move', async () => {
  const event = newEvent({ name: 'Wedding', date: '', venue: '' }, 20)
  const maya = newGuest('Maya')
  const raj = newGuest('Raj')
  const guests = [maya, raj]
  const plan = { version: 1, guests, assignment: { [maya.id]: 'T01', [raj.id]: 'T02' } }
  vi.mocked(usePublication).mockReturnValue({
    plan, confirmed: null, publishing: false, loading: false, error: '', retry: vi.fn(), publish: vi.fn(),
  })
  const user = userEvent.setup()
  render(<SeatingStep eventId="event" savedRev={1} base="" run={{ state: 'idle' }} generate={vi.fn()} update={vi.fn()}
    event={{ ...event, guests, seating: {
      assignment: { [maya.id]: 'T02', [raj.id]: 'T01' }, baseVersion: 1,
      seconds: 1, stale: false, status: 'feasible',
    } }} />)
  expect(document.querySelectorAll('.move-path')).toHaveLength(2)
  expect(document.querySelector('.guest-traveler')).toBeNull()
  await user.click(screen.getByRole('button', { name: /Maya.*Why/ }))
  const first = document.querySelector('.guest-traveler')
  expect(first).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Raj.*Why/ }))
  expect(first).not.toBeInTheDocument()
  expect(document.querySelectorAll('.guest-traveler')).toHaveLength(1)
})
