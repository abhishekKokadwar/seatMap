import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Quality } from './Quality'

const score = { alone: 0, household_splits: 3, close_apart: 1, knows_apart: 20, avoid_shared: 0, warm_missed: 5, total: 40 }

it('says nobody sits among strangers and compares with a simple planner', () => {
  render(<Quality score={score} baseline={{ ...score, alone: 12, total: 100 }} />)
  expect(screen.getByText('Nobody sits among strangers')).toBeInTheDocument()
  expect(screen.getByText('1 close pair seated apart')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Compare with simple planner' })).toBeVisible()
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

it('reports the weighted difference honestly for ties, zero and worse scores', () => {
  const original = HTMLDialogElement.prototype.showModal
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  try {
    const view = (total: number) => <Quality score={{ ...score, total }} baseline={{ ...score, total: 1 }} />
    const { rerender } = render(view(0))
    fireEvent.click(screen.getByRole('button'))
    expect(screen.getByText('SeatMap scores 1 penalty point lower')).toBeVisible()
    rerender(view(1))
    expect(screen.getByText('Equal preference penalties')).toBeVisible()
    rerender(view(12))
    expect(screen.getByText('SeatMap scores 11 penalty points higher')).toBeVisible()
    rerender(<Quality score={score} />)
    expect(screen.queryByRole('button')).toBeNull()
  } finally {
    if (original) HTMLDialogElement.prototype.showModal = original
    else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  }
})
