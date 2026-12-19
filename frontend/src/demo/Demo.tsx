import { PlannerComparison } from '../components/Quality'
import type { Overlay } from '../lib/overlays'
import { PresentationButton } from '../components/PresentationButton'
import {
  ArrowRight,
  Check,
  Download,
  Lock,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import { useMemo, useReducer, useState } from 'react'
import { counters, hallTables, initialState, step, stepOf, STEPS, type Action, type State } from './flow'
import { Hall, HallLegend } from '../components/Hall'
import { download } from '../lib/download'
import type { HallSetup } from '../lib/layout'
import { diff, findGuests, moveProof, rosterCsv, summary } from '../lib/plan'
import './demo.css'
import { scenario } from './scenario'

const setup: HallSetup = { stage: 'top', entrance: 'bottom', dance: 'centre' }
const NOBODY = {}
const names = Object.fromEntries(scenario.guests.map((g) => [g.id, g.name]))

const COPY: Record<State['stage'], { title: string; text: string; action?: [Action, string] }> = {
  start: {
    title: 'Seat everyone',
    text: '396 guests have confirmed. Seat them at 40 tables and keep every rule: warmth for the grandparents, wheelchair spaces, and the two uncles apart.',
    action: ['generate', 'Generate seating'],
  },
  drafted: {
    title: 'Publish the plan',
    text: 'Every confirmed guest has a seat and no rule is broken. Publishing makes it the plan ushers use.',
    action: ['publish', 'Publish v1'],
  },
  published: {
    title: 'A family RSVPs late',
    text: 'v1 is live. On the wedding morning, four more guests confirm.',
    action: ['rsvp', 'Receive late RSVP'],
  },
  rsvp: {
    title: 'Replan',
    text: 'Seat the Sharmas while moving as few seated guests as possible. Ushers keep seeing v1 until you publish.',
    action: ['replan', 'Replan'],
  },
  preview: {
    title: 'Review, then publish',
    text: 'Only the highlighted tables change. Nothing changes for ushers until you publish v2.',
    action: ['publish', 'Publish v2'],
  },
  republished: {
    title: 'Try an impossible request',
    text: 'One more guest confirms and needs a wheelchair space, but all 8 are taken.',
    action: ['request-wheelchair', 'Add wheelchair request'],
  },
  blocked: {
    title: 'The venue confirms one more space',
    text: 'Add a wheelchair space at ' + scenario.recovery.table + ' and check the updated plan before publishing.',
    action: ['recover', 'Add space and retry'],
  },
  recovered: {
    title: '401 seated, nobody moved',
    text: 'Harish Kapoor joins ' + scenario.recovery.table + '. Ushers still see v2 until you publish.',
    action: ['publish', 'Publish v3'],
  },
  resolved: {
    title: 'All 401 guests are on the live roster',
    text: 'Ushers can now look up Harish Kapoor. All 400 previous assignments are unchanged.',
  },
}

/** New guests grouped by table, so a family seated together reads as one line. */
function groupArrivals(ids: string[], assignment: Record<string, string>) {
  const byTable = new Map<string, string[]>()
  for (const id of ids) byTable.set(assignment[id], [...(byTable.get(assignment[id]) ?? []), id])
  return [...byTable].map(([table, ids]) => ({ table, ids }))
}

export default function Demo() {
  const [state, dispatch] = useReducer((s: State, a: Action) => step(s, a), undefined, () => initialState())
  const [reviewed, setReviewed] = useState(false)
  const [overlay, setOverlay] = useState<Overlay>('seating')
  const [overview, setOverview] = useState(false) // user chose "Show whole hall" during preview
  const act = (action: Action) => {
    setOverview(false)
    setOverlay('seating')
    if (action === 'restart') setReviewed(false)
    dispatch(action)
  }

  const { stage, published, draft } = state
  const current = stepOf(stage)
  const plan = draft ?? published
  const stats = counters(state)
  const tables = hallTables(state)
  const changes = useMemo(
    () => (stage === 'preview' && published && draft ? diff(published.assignment, draft.assignment) : null),
    [stage, published, draft],
  )
  const arrivals = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const id of changes?.added ?? []) counts[draft!.assignment[id]] = (counts[draft!.assignment[id]] ?? 0) + 1
    return counts
  }, [changes, draft])
  const moves = (changes?.moved ?? []).map((m) => ({ ...m, name: names[m.id] }))
  const focus = changes && !overview ? [...new Set(moves.flatMap((m) => [m.from, m.to]))] : null
  const copy = COPY[stage]

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          SeatMap
        </a>
        <div className="demo-event">
          <h1>Mehta wedding</h1>
          <p>Winter reception · 40 tables · {stage === 'recovered' || stage === 'resolved' ? 401 : 400} places</p>
        </div>
        <div className="versions" aria-label="Plan versions">
          {published && (
            <span className="chip live">
              <Lock size={14} aria-hidden /> v{published.version} Published
            </span>
          )}
          {draft && <span className="chip preview">v{draft.version} {draft.version === 1 ? 'Draft' : 'Preview'}</span>}
        </div>
        <PresentationButton />
        <button className="ghost" onClick={() => act('restart')}>
          <RotateCcw size={16} aria-hidden /> Restart demo
        </button>
      </header>

      <ol className="stepper" aria-label="Demo steps">
        {STEPS.map((label, i) => (
          <li key={label} className={i < current ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined}>
            <span className="step-num">{i < current ? <Check size={14} aria-label="done" /> : i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      <main className="layout">
        <section className="card hall-card" aria-labelledby="hall-title">
          <div className="card-head">
            <h2 id="hall-title">Hall plan</h2>
            <span className="showing">
              {plan ? `Showing v${plan.version} ${draft ? (draft.version === 1 ? 'draft' : 'preview') : 'published'}` : 'No seating yet'}
            </span>
            {changes && (
              <button className="ghost small" onClick={() => { setReviewed(true); setOverview(!overview) }}>
                {overview ? 'Zoom to changes' : 'Show whole hall'}
              </button>
            )}
          </div>
          <Hall
            overlay={overlay}
            capacityOnly={!plan}
            setup={setup}
            tables={tables}
            guests={scenario.guests}
            assignment={plan?.assignment ?? NOBODY}
            stagger={stage === 'drafted'}
            arrivals={stage === 'recovered' ? { [scenario.recovery.table]: 1 } : arrivals}
            moves={moves}
            focus={stage === 'recovered' ? [scenario.recovery.table] : focus}
            reveal={stage === 'preview' && !reviewed}
          />
          <HallLegend tables={tables} overlay={overlay} onChange={setOverlay} also="changed" />
        </section>

        <aside className="panel">
          <dl className="stats">
            <div className={stats.seated < stats.confirmed ? 'attention' : ''}>
              <dt>confirmed guests seated</dt>
              <dd data-testid="seated">{`${stats.seated} / ${stats.confirmed}`}</dd>
            </div>
            <div>
              <dt>seats available</dt>
              <dd data-testid="available">{stats.available}</dd>
            </div>
            <div>
              <dt>rules broken</dt>
              <dd>{plan ? 0 : '–'}</dd>
            </div>
          </dl>

          {stage === 'rsvp' && (
            <section className="card moment rsvp" aria-live="polite">
              <p className="eyebrow"><MessageCircle size={16} aria-hidden /> New RSVP · just now</p>
              <h2>The Sharma family: 4 confirmed</h2>
              <p>{scenario.late_rsvp.map((id) => names[id]).join(', ')}</p>
              <p className="muted">Request: Dadi sits with her sister, Shanti Sharma, at T03.</p>
            </section>
          )}

          {changes && draft && published && (
            <section className="card moment hero" aria-live="polite">
              <p className="eyebrow">v2 preview compared with published v1</p>
              <h2 className="hero-line">{summary(changes)}</h2>
              {moveProof(changes, scenario.v2) && (
                <p className="demo-proof"><ShieldCheck size={17} aria-hidden /> Minimum moves proven</p>
              )}
              <ul className="changes">
                {changes.moved.map((m) => (
                  <li key={m.id} className="moved">
                    <ArrowRight size={18} aria-hidden />
                    <div>
                      <strong>{names[m.id]}</strong> <span className="route">{m.from} → {m.to}</span>
                      <p>{scenario.v2.reasons[m.id]}</p>
                    </div>
                  </li>
                ))}
                {groupArrivals(changes.added, draft.assignment).map(({ table, ids }) => (
                  <li key={table} className="added">
                    <UserPlus size={18} aria-hidden />
                    <div>
                      <strong>{ids.map((id) => names[id]).join(', ')}</strong>{' '}
                      <span className="route">new → {table}</span>
                      {ids.map((id) => scenario.v2.reasons[id] && <p key={id}>{scenario.v2.reasons[id]}</p>)}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="muted">
                The other {Object.keys(published.assignment).length - changes.moved.length - changes.removed.length} seated guests keep their seats.
              </p>
            </section>
          )}

          {stage === 'blocked' && state.blocked && (
            <section className="card moment blocked" role="status">
              <p className="eyebrow"><ShieldCheck size={16} aria-hidden /> Replan blocked · published plan protected</p>
              <h2>{names[scenario.blocked_request]} needs a wheelchair space</h2>
              {state.blocked.map((m) => (
                <p key={m} className="reason">{m}</p>
              ))}
              <ul className="assurances">
                <li><Check size={16} aria-hidden /> Ushers still see v{published?.version}</li>
                <li><Check size={16} aria-hidden /> Nobody’s seat moved</li>
              </ul>
            </section>
          )}

          <section className="card action" aria-labelledby="step-title">
            <p className="eyebrow">Step {current + 1} of 5</p>
            <h2 id="step-title">{copy.title}</h2>
            <p>{copy.text}</p>
            {copy.action && (
              <button className="primary" onClick={() => act(copy.action![0])}>
                {copy.action[1]}
              </button>
            )}
          </section>

          {stage === 'drafted' && scenario.v1.baseline && (
            <PlannerComparison score={scenario.v1.score} baseline={scenario.v1.baseline} />
          )}
          <Lookup state={state} />
        </aside>
      </main>
    </div>
  )
}

function Lookup({ state }: { state: State }) {
  const [query, setQuery] = useState('')
  const live = state.published
  const results = live ? findGuests(query, scenario.guests, live.assignment) : []

  return (
    <section className="card lookup" aria-labelledby="lookup-title">
      <h2 id="lookup-title">Usher lookup</h2>
      <p className="muted">Searches the published plan only.</p>
      <label htmlFor="guest-search">Find a guest</label>
      <div className="search">
        <Search size={18} aria-hidden />
        <input
          id="guest-search"
          type="search"
          placeholder="e.g. Nani"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          disabled={!live}
        />
      </div>
      {!live ? (
        <p className="muted">Publish a plan to look up guests.</p>
      ) : query.trim() ? (
        <ul className="results" aria-live="polite">
          {results.length ? (
            results.map(({ guest, table }) => (
              <li key={guest.id}>
                <span>{guest.name}</span> <strong>{table}</strong>
              </li>
            ))
          ) : (
            <li className="muted">No seated guest matches “{query}”.</li>
          )}
        </ul>
      ) : null}
      <button
        className="secondary"
        disabled={!live}
        onClick={() => live && download(`seatmap-published-v${live.version}.csv`, rosterCsv(live.assignment, scenario.guests))}
      >
        <Download size={16} aria-hidden /> Download published roster
      </button>
    </section>
  )
}
