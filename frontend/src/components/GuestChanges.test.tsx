import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { diff } from '../lib/plan'
import { GuestChanges } from './GuestChanges'

it('selects a movement by ID even when arrivals and departures share a name', async () => {
  const before = { a: 'T03', b: 'T05', d: 'T07' }
  const after = { a: 'T12', c: 'T03', d: 'T07' }
  const onSelect = vi.fn()
  const names = new Map([['a', 'Maya'], ['b', 'Raj'], ['c', 'Raj'], ['d', 'Dev']])
  render(<GuestChanges before={before} after={after} changes={diff(before, after)}
    names={names} selected="a" onSelect={onSelect} />)
  expect(screen.getAllByRole('button')).toHaveLength(3)
  expect(screen.getByRole('button', { name: /Maya.*T03.*T12/ })).toHaveAttribute('aria-pressed', 'true')
  const user = userEvent.setup()
  await user.tab()
  await user.keyboard('{Enter}')
  await user.click(screen.getByRole('button', { name: /Raj.*New.*T03/ }))
  await user.click(screen.getByRole('button', { name: /Raj.*Departed from T05/ }))
  expect(onSelect.mock.calls).toEqual([['a'], ['c'], ['b']])
})

it('explains a replan with no changed guests', () => {
  render(<GuestChanges before={{}} after={{}} changes={diff({}, {})} names={new Map()} selected={null} onSelect={vi.fn()} />)
  expect(screen.getByText('Everyone keeps their table.')).toBeVisible()
  expect(screen.queryByRole('button')).toBeNull()
})
