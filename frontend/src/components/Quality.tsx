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
      {baseline && baseline.total > score.total && (
        <p className="muted small-text baseline">
          A simple planner (needs first, then families in list order) would leave{' '}
          {plural(baseline.alone, 'guest')} among strangers and miss{' '}
          {score.total ? `${(baseline.total / score.total).toFixed(1)}×` : 'more'} as many wishes.
        </p>
      )}
      {proven && <p className="muted small-text">Proven: no seating can meet more of these wishes.</p>}
    </>
  )
}
