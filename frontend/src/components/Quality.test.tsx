import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Quality } from './Quality'

const score = { alone: 0, household_splits: 3, close_apart: 1, knows_apart: 20, avoid_shared: 0, warm_missed: 5, total: 40 }

it('says nobody sits among strangers and compares with a simple planner', () => {
  render(<Quality score={score} baseline={{ ...score, alone: 12, total: 100 }} />)
  expect(screen.getByText('Nobody sits among strangers')).toBeInTheDocument()
  expect(screen.getByText('1 close pair seated apart')).toBeInTheDocument()
  expect(screen.getByText(/would leave 12 guests among strangers and miss 2.5× as many wishes/)).toBeInTheDocument()
})

it('only claims a proof when the solver proved it', () => {
  const { rerender } = render(<Quality score={{ ...score, alone: 2, proven_gap: 0 }} />)
  expect(screen.getByText('2 guests have nobody they know at their table')).toBeInTheDocument()
  expect(screen.getByText(/Proven: no seating/)).toBeInTheDocument()
  rerender(<Quality score={{ ...score, proven_gap: 4 }} />)
  expect(screen.queryByText(/Proven/)).not.toBeInTheDocument()
})

it('shows nothing for seatings saved before scores existed', () => {
  const { container } = render(<Quality />)
  expect(container).toBeEmptyDOMElement()
})
