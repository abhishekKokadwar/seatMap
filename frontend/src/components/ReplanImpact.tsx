import { CircleCheck, Info } from 'lucide-react'
import type { Seating } from '../lib/event'
import { moveProof, summary, type Diff } from '../lib/plan'

type Props = {
  changes: Diff
  unchanged: number
  result: Pick<Seating, 'moves' | 'minimumMovesProven' | 'solveSeconds' | 'hardRuleViolations'> & { seconds?: number }
}

function duration(seconds: number) {
  return seconds < 0.01 ? '<0.01 s' : `${seconds.toFixed(2)} s`
}

export function ReplanImpact({ changes, unchanged, result }: Props) {
  const proven = moveProof(changes, result)
  const count = changes.moved.length
  const time = result.solveSeconds ?? result.seconds
  return (
    <section className="replan-impact" aria-label="Replan impact" aria-live="polite">
      <h2 className="hero-line">{summary(changes)}</h2>
      <dl>
        <div><dt>Unchanged</dt><dd>{unchanged}</dd></div>
        {result.hardRuleViolations !== undefined && (
          <div><dt>Rules broken</dt><dd>{result.hardRuleViolations}</dd></div>
        )}
        {time !== undefined && (
          <div><dt>{result.solveSeconds === undefined ? 'Total time' : 'Solver time'}</dt><dd>{duration(time)}</dd></div>
        )}
      </dl>
      <p className={proven ? 'proof confirmed' : 'proof'}>
        {proven ? <CircleCheck size={17} aria-hidden /> : <Info size={17} aria-hidden />}
        {proven
          ? count === 0 ? 'Minimum proven. No moves needed.' : `Minimum proven. At least ${count} ${count === 1 ? 'move was' : 'moves were'} needed.`
          : 'Valid plan. Minimum moves not proven.'}
      </p>
    </section>
  )
}
