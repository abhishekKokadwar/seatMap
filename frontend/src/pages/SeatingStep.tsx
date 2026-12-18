import { CircleAlert, CircleCheck, RefreshCw, Sparkles, TriangleAlert, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { GuestPicker } from '../components/GuestPicker'
import { Hall, HallLegend } from '../components/Hall'
import { Spinner } from '../components/ui'
import { usePublication } from '../lib/usePublication'
import { PublishedRoster } from '../components/PublishedRoster'
import { places, sameSolverInput, wishes, type WeddingEvent } from '../lib/event'
import { useHallWidth } from '../lib/hallWidth'
import { NEEDS } from '../lib/needs'

import { diff, summary } from '../lib/plan'
import type { Change } from '../lib/eventDoc'

export type Run =
  | { state: 'idle'; fresh?: boolean }
  | { state: 'solving'; started: number }
  | { state: 'blocked'; messages: string[]; input: WeddingEvent }
  | { state: 'failed'; message: string }

type Props = { eventId: string; savedRev: number | null; event: WeddingEvent; run: Run; generate: (version?: number) => void; update: (change: Change) => void; base: string }

export function SeatingStep({ eventId, savedRev, update, event, run, generate, base }: Props) {
  const { plan, loading, error, retry, publish } = usePublication(eventId)
  const [overview, setOverview] = useState(false)
  const { seating, guests, tables } = event
  const [manualTable, setManualTable] = useState<string | null>(null)
  const [guestId, setGuestId] = useState<string | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const [hallBox, width] = useHallWidth()
  const setMap = useCallback((node: HTMLDivElement | null) => {
    mapRef.current = node
    hallBox(node)
  }, [hallBox])
  const solving = run.state === 'solving'
  const assignment = seating?.assignment ?? {}
  const guest = guests.find((g) => g.id === guestId)
  const locatedTable = guest && tables.find((t) => t.id === assignment[guest.id])?.id
  const table = guest ? locatedTable ?? null : manualTable
  const seated = guests.filter((g) => assignment[g.id]).length
  const current = !!seating && !seating.stale
  const blocked = run.state === 'blocked' && sameSolverInput(run.input, event) ? run.messages : null

  const preview = plan && current && seating.baseVersion === plan.version && !solving
  const changes = preview ? diff(plan.assignment, assignment) : null
  const names = new Map([...(plan?.guests ?? []), ...guests].map((g) => [g.id, g.name]))
  const arrivals: Record<string, number> = {}
  for (const id of changes?.added ?? []) {
    const destination = assignment[id]
    arrivals[destination] = (arrivals[destination] ?? 0) + 1
  }
  const moves = (changes?.moved ?? [])
    .filter((move) => tables.some((t) => t.id === move.from))
    .map((move) => ({ ...move, name: names.get(move.id) ?? move.id }))
  const focus = [...new Set(moves.flatMap((move) => [move.from, move.to]))]

  function discard() {
    if (!plan) return
    setManualTable(null)
    update((now) => ({
      ...now,
      seating: { status: 'feasible', assignment: plan.assignment, stale: true, seconds: 0 },
    }))
  }

  return (
    <div className="split">
      <section className="card hall-card" aria-labelledby="plan-title">
        <div className="card-head">
          <h2 id="plan-title">{preview ? `v${plan.version + 1} Preview` : 'Seating plan'}</h2>
          {focus.length > 0 && !locatedTable && (
            <button className="ghost small" type="button" onClick={() => setOverview(!overview)}>
              {overview ? 'Zoom to changes' : 'Show whole hall'}
            </button>
          )}
          <p className="muted">{seating ? 'Click a table to see who sits there' : 'Seats fill in when you generate'}</p>
        </div>
        <div ref={setMap}>
          <Hall
            width={width}
            setup={event.hall}
            tables={tables}
            guests={guests}
            assignment={assignment}
            arrivals={arrivals}
            moves={moves}
            focus={locatedTable || overview || !focus.length ? null : focus}
            zoomDelayMs={overview ? 0 : 500}
            stagger={!plan && run.state === 'idle' && run.fresh}
            locatedTable={locatedTable}
            selected={new Set(table ? [table] : [])}
            onToggle={seating ? (id) => {
              setGuestId(null)
              setManualTable(table === id ? null : id)
            } : undefined}
            busy={solving}
          />
        </div>
        <HallLegend also={preview ? 'changed' : 'taken'} />
      </section>

      <aside className="panel">
        <dl className="stats two">
          <div><dt>guests seated</dt><dd data-testid="seated">{`${seated} / ${guests.length}`}</dd></div>
          <div><dt>seats available</dt><dd data-testid="available">{places(tables) - seated}</dd></div>
        </dl>

        {error && (
          <div role="alert" className="card">
            <p>{error}</p>
            <button type="button" className="secondary" onClick={retry}>Check published roster again</button>
          </div>
        )}
        {preview && changes && (
          <section className="card moment review" aria-label="Review changes">
            <h2>{summary(changes)}</h2>
            <p>Ushers still see v{plan.version} until you publish.</p>
            {seating.minimumMovesProven && <p className="muted">Minimum number of moves confirmed.</p>}
            <ul>
              {changes.moved.map(({ id, from, to }) => (
                <li key={id}><strong>{names.get(id)}</strong> {from} &rarr; {to}</li>
              ))}
              {changes.added.map((id) => (
                <li key={id}>{names.get(id)} &middot; New &rarr; {assignment[id]}</li>
              ))}
              {changes.removed.map((id) => (
                <li key={id}>{names.get(id)} &middot; Departed from {plan.assignment[id]}</li>
              ))}
            </ul>
            <button type="button" className="primary wide" disabled={loading || !!error || savedRev === null}
              onClick={() => publish(savedRev)}>Publish v{plan.version + 1}</button>
            <button type="button" className="secondary wide" disabled={loading} onClick={discard}>Discard preview</button>
          </section>
        )}
        {solving ? (
          <Solving started={run.started} guests={guests.length} />
        ) : !guests.length ? (
          <section className="card">
            <h2>Add guests first</h2>
            <p className="muted">There is nobody to seat yet.</p>
            <a className="button primary wide" href={`${base}/guests`}><Users size={18} aria-hidden /> Add guests</a>
          </section>
        ) : (
          <>
            {blocked && <Blocked messages={blocked} base={base} kept={!!seating} />}
            {run.state === 'failed' && (
              <section className="card moment failed" role="alert">
                <h2><TriangleAlert size={20} aria-hidden /> No seating this time</h2>
                <p>{run.message}</p>
              </section>
            )}
            {seating?.stale && !blocked && (
              <div className="notice">
                <CircleAlert size={18} aria-hidden />
                <p>The hall, guests or rules changed since this plan was made. {plan ? 'Replan' : 'Generate again'} to update it.</p>
              </div>
            )}
            {!seating && run.state === 'idle' && (
              <section className="card">
                <h2>Ready to seat {guests.length} {guests.length === 1 ? 'guest' : 'guests'}</h2>
                <p className="muted">SeatMap meets every rule and need first, then keeps as many families together as it can.</p>
              </section>
            )}
            {current && <Result event={event} />}
            {!preview && (
              <button type="button" className={`${current ? 'secondary' : 'primary'} wide`}
                disabled={loading || !!error}
                onClick={() => { setOverview(false); setManualTable(null); generate(plan?.version) }}>
                {run.state === 'failed' ? 'Retry' : plan ? 'Replan' : seating
                  ? <><RefreshCw size={18} aria-hidden /> Generate again</>
                  : <><Sparkles size={18} aria-hidden /> Generate seating</>}
              </button>
            )}
          </>
        )}

        {seating && !solving && (
          <TableGuests event={event} table={table} guest={guest?.id ?? null}
            onGuest={(id) => { setGuestId(id); setManualTable(null) }}
            onShowTable={locatedTable ? () => {
              const marker = mapRef.current?.querySelector<SVGGElement>('.table.located')
              marker?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
              marker?.focus({ preventScroll: true })
            } : undefined} />
        )}
        {plan ? <PublishedRoster key={plan.version} plan={plan} /> : (
          <button type="button" className="primary wide" disabled={loading || !!error || !current || solving || savedRev === null}
            onClick={() => publish(savedRev)}>Publish plan</button>
        )}
      </aside>
    </div>
  )
}

function Solving({ started, guests }: { started: number; guests: number }) {
  const [now, setNow] = useState(started)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <section className="card moment" role="status">
      <h2><Spinner /> Finding seats for {guests} guests</h2>
      <p className="muted">The solver is running on AWS. Large weddings take about 15 seconds.</p>
      <div className="bar indeterminate"><span /></div>
      <p className="muted small-text" aria-hidden>{Math.max(0, Math.round((now - started) / 1000))} s</p>
    </section>
  )
}

function Result({ event }: { event: WeddingEvent }) {
  const { assignment, seconds, status } = event.seating!
  const w = wishes(event, assignment)
  return (
    <section className="card moment result" role="status">
      <h2><CircleCheck size={22} aria-hidden /> Everyone has a seat</h2>
      <ul className="checks">
        <li>Every rule and need is met</li>
        {w.families > 0 && <li>{w.familiesTogether} of {w.families} families share one table</li>}
        {w.likeWarm > 0 && <li>{w.gotWarm} of {w.likeWarm} guests who like warmth have a warm table</li>}
      </ul>
      <p className="muted small-text">
        {status === 'optimal' ? 'No better arrangement exists.' : 'Best arrangement found in the time allowed.'} Solved on AWS in {seconds} s.
      </p>
    </section>
  )
}

function Blocked({ messages, base, kept }: { messages: string[]; base: string; kept: boolean }) {
  return (
    <section className="card moment blocked" role="alert">
      <h2><CircleAlert size={22} aria-hidden /> These needs can’t all be met</h2>
      {messages.length ? (
        messages.map((m) => <p key={m} className="reason">{m}</p>)
      ) : (
        <p className="reason">Together, the rules and needs leave no valid seating. Try removing your newest rule.</p>
      )}
      <p>{kept && 'Your last seating plan is unchanged. '} {messages.some((m) => m.includes('wheelchair'))
        ? 'Check the wheelchair spaces with the venue and update the hall before retrying.'
        : 'Review the rules and hall before retrying.'}</p>
      <div className="pills">
        <a className="pill" href={`${base}/hall`}>Change the hall</a>
        <a className="pill" href={`${base}/guests`}>Change guests</a>
        <a className="pill" href={`${base}/rules`}>Change rules</a>
      </div>
    </section>
  )
}

type TableGuestsProps = {
  event: WeddingEvent
  table: string | null
  guest: string | null
  onGuest: (id: string | null) => void
  onShowTable?: () => void
}

function TableGuests({ event, table, guest, onGuest, onShowTable }: TableGuestsProps) {
  const { guests, tables } = event
  const { assignment } = event.seating!
  const info = tables.find((t) => t.id === table)
  const here = info ? guests.filter((g) => assignment[g.id] === info.id).sort((a, b) => a.household.localeCompare(b.household)) : []

  return (
    <section className="card" aria-labelledby="find-title">
      <div className="card-head">
        <h2 id="find-title">{info ? `Table ${info.id}` : 'Find a guest'}</h2>
        {info && (
          <p className="muted">
            {[`${here.length} of ${info.seats + info.wheelchair_spaces} places`, info.warm && 'warm', info.draughty && 'draughty'].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
      <GuestPicker
        label="Guest name"
        guests={guests}
        value={guest}
        onChange={onGuest}
      />
      {guest && !info && <p className="nothing" role="status">No table in this plan. Generate or replan to seat this guest.</p>}
      {onShowTable && <button type="button" className="secondary small" onClick={onShowTable}>Show {info?.id} on map</button>}
      {info && (
        <ul className="table-guests" aria-label={`Guests at ${info.id}`}>
          {here.map((g) => (
            <li key={g.id} className={g.id === guest ? 'found' : ''}>
              <span>{g.name} {g.household && <small>{g.household}</small>}</span>
              <span className="need-icons">
                {NEEDS.filter((n) => g[n.key]).map(({ key, icon: Icon, label }) => <Icon key={key} size={16} role="img" aria-label={label} />)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
