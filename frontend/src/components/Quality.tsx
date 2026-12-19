import { useState } from 'react'
import { Dialog } from './ui'
import './comparison.css'
import type { Score } from '../lib/event'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** What the solver's independent checker counted, next to what a simple planner would do. */
export function Quality({ score, baseline }: { score?: Score; baseline?: Score }) {
  if (!score) return null
  const lines = [
    score.alone === 0
      ? 'Nobody sits among strangers'
      : `${plural(score.alone, 'guest')} ${score.alone === 1 ? 'has' : 'have'} nobody they know at their table`,
  ]
  if (score.close_apart) lines.push(`${plural(score.close_apart, 'close pair')} seated apart`)
  if (score.avoid_shared) lines.push(`${plural(score.avoid_shared, 'pair')} who'd rather not share a table do`)
  const proven = score.proven_gap === 0
  return (
    <>
      <ul className="checks quality">
        {lines.map((line) => <li key={line}>{line}</li>)}
      </ul>
      {baseline && <PlannerComparison score={score} baseline={baseline} />}
      {proven && <p className="muted small-text">Proven: no seating can meet more of these wishes.</p>}
    </>
  )
}

const metrics = [
  ['alone', 'Guests without a familiar face'],
  ['close_apart', 'Close pairs seated apart'],
  ['household_splits', 'Extra tables used by families'],
  ['warm_missed', 'Warmth preferences missed'],
  ['avoid_shared', 'Pairs who prefer to sit apart seated together'],
  ['knows_apart', 'Acquaintance pairs seated apart'],
] as const

export function PlannerComparison({ score, baseline }: { score: Score; baseline: Score }) {
  const [open, setOpen] = useState(false)
  const delta = baseline.total - score.total
  const headline = delta === 0 ? 'Equal preference penalties'
    : 'SeatMap scores ' + Math.abs(delta) + ' penalty point' + (Math.abs(delta) === 1 ? '' : 's')
      + (delta > 0 ? ' lower' : ' higher')
  return (
    <>
      <button type="button" className="secondary small" onClick={() => setOpen(true)}>
        Compare with simple planner
      </button>
      {open && (
        <Dialog title="Simple planner vs SeatMap" onClose={() => setOpen(false)}>
          <div className="planner-comparison">
            <p>{headline}</p>
            <table>
              <caption>Both plans meet the hard rules. Lower is better in each row.</caption>
              <thead>
                <tr><th scope="col">Measure</th><th scope="col">Simple planner</th><th scope="col">SeatMap</th></tr>
              </thead>
              <tbody>
                {metrics.map(([key, label]) => {
                  const max = Math.max(baseline[key], score[key])
                  if (!max) return null
                  return (
                    <tr key={key}>
                      <th scope="row">{label}</th>
                      {[baseline[key], score[key]].map((value, i) => (
                        <td key={i}>
                          {value}
                          <span aria-hidden="true" style={{ width: (100 * value / max) + '%' }} />
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr><th scope="row">Weighted penalty</th><td>{baseline.total}</td><td>{score.total}</td></tr>
              </tfoot>
            </table>
            <p>The simple planner seats guests with requirements first, then families in list order.
              Both plans use the same preference weights. Compare bars within each row.</p>
          </div>
        </Dialog>
      )}
    </>
  )
}
