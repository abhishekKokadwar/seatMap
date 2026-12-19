import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { diff, moveProof } from '../lib/plan'
import { ReplanImpact } from './ReplanImpact'

const changes = diff({ a: 'T01', b: 'T02', c: 'T03' }, { a: 'T02', b: 'T02', d: 'T01' })

it('ties proof to the displayed diff, separately from guest arrivals and departures', () => {
  expect(moveProof(changes, { moves: 1, minimumMovesProven: true })).toBe(true)
  expect(moveProof(changes, { moves: 0, minimumMovesProven: true })).toBe(false)
  expect(moveProof(changes, { minimumMovesProven: true })).toBe(false)
  expect(moveProof(changes, { moves: 1, minimumMovesProven: false })).toBe(false)
})

it('shows verified metrics and distinguishes total elapsed time from solver time', () => {
  const { rerender } = render(<ReplanImpact changes={changes} unchanged={1}
    result={{ moves: 1, minimumMovesProven: true, hardRuleViolations: 0, solveSeconds: 0.692, seconds: 3 }} />)
  const impact = screen.getByRole('region', { name: 'Replan impact' })
  expect(impact).toHaveTextContent('1 added')
  expect(impact).toHaveTextContent('1 removed')
  expect(impact).toHaveTextContent('Minimum proven')
  expect(impact).toHaveTextContent('0.69 s')
  expect(impact).toHaveTextContent('Rules broken')
  rerender(<ReplanImpact changes={changes} unchanged={1} result={{ seconds: 3 }} />)
  expect(impact).toHaveTextContent('Total time')
  expect(impact).toHaveTextContent('3.00 s')
  expect(impact).not.toHaveTextContent('Rules broken')
  expect(impact).toHaveTextContent('Minimum moves not proven')
})

it('reports a certified zero-move solution and formats very short runs', () => {
  render(<ReplanImpact changes={diff({ a: 'T01' }, { a: 'T01', b: 'T01' })} unchanged={1}
    result={{ moves: 0, minimumMovesProven: true, solveSeconds: 0.001 }} />)
  expect(screen.getByText(/No moves needed/)).toBeVisible()
  expect(screen.getByText('<0.01 s')).toBeVisible()
})
