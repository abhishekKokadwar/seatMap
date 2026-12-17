import { CircleAlert, CircleCheck, Download, RefreshCw, Sparkles, TriangleAlert, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { GuestPicker } from '../components/GuestPicker'
import { Hall, HallLegend } from '../components/Hall'
import { Spinner } from '../components/ui'
import { download } from '../lib/download'
import { places, sameSolverInput, wishes, type WeddingEvent } from '../lib/event'
import { useHallWidth } from '../lib/hallWidth'
import { NEEDS } from '../lib/needs'
import { rosterCsv } from '../lib/plan'

export type Run =
  | { state: 'idle'; fresh?: boolean }
  | { state: 'solving'; started: number }
  | { state: 'blocked'; messages: string[]; input: WeddingEvent }
  | { state: 'failed'; message: string }

type Props = { event: WeddingEvent; run: Run; generate: () => void; base: string }

export function SeatingStep({ event, run, generate, base }: Props) {
  const { seating, guests, tables } = event
  const [table, setTable] = useState<string | null>(null)
  const [hallBox, width] = useHallWidth()
  const solving = run.state === 'solving'
  const assignment = seating?.assignment ?? {}
  const seated = guests.filter((g) => assignment[g.id]).length
  const current = !!seating && !seating.stale
  const blocked = run.state === 'blocked' && sameSolverInput(run.input, event) ? run.messages : null

  return (
    <div className="split">
      <section className="card hall-card" aria-labelledby="plan-title">
        <div className="card-head">
          <h2 id="plan-title">Seating plan</h2>
          <p className="muted">{seating ? 'Click a table to see who sits there' : 'Seats fill in when you generate'}</p>
        </div>
        <div ref={hallBox}>
          <Hall
            width={width}
            setup={event.hall}
            tables={tables}
            guests={guests}
            assignment={assignment}
            stagger={run.state === 'idle' && run.fresh}
            selected={new Set(table ? [table] : [])}
            onToggle={seating ? (id) => setTable(table === id ? null : id) : undefined}
            busy={solving}
          />
        </div>
        <HallLegend also="taken" />
      </section>

      <aside className="panel">
        <dl className="stats two">
          <div><dt>guests seated</dt><dd data-testid="seated">{`${seated} / ${guests.length}`}</dd></div>
          <div><dt>seats available</dt><dd data-testid="available">{places(tables) - seated}</dd></div>
        </dl>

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
                <p>The hall, guests or rules changed since this plan was made. Generate again to update it.</p>
              </div>
            )}
            {!seating && run.state === 'idle' && (
              <section className="card">
                <h2>Ready to seat {guests.length} {guests.length === 1 ? 'guest' : 'guests'}</h2>
                <p className="muted">SeatMap meets every rule and need first, then keeps as many families together as it can.</p>
              </section>
            )}
            {current && <Result event={event} />}
            <button type="button" className={`${current ? 'secondary' : 'primary'} wide`} onClick={generate}>
              {seating ? <><RefreshCw size={18} aria-hidden /> Generate again</> : <><Sparkles size={18} aria-hidden /> Generate seating</>}
            </button>
          </>
        )}

        {seating && !solving && <TableGuests event={event} table={table} onTable={setTable} />}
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
      <p>{kept && 'Your last seating plan is unchanged. '}Make a change, then generate again.</p>
      <div className="pills">
        <a className="pill" href={`${base}/hall`}>Change the hall</a>
        <a className="pill" href={`${base}/guests`}>Change guests</a>
        <a className="pill" href={`${base}/rules`}>Change rules</a>
      </div>
    </section>
  )
}

type TableGuestsProps = { event: WeddingEvent; table: string | null; onTable: (id: string | null) => void }

function TableGuests({ event, table, onTable }: TableGuestsProps) {
  const { guests, tables } = event
  const { assignment } = event.seating!
  const [guest, setGuest] = useState<string | null>(null)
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
        onChange={(id) => {
          setGuest(id)
          if (id) onTable(assignment[id] ?? null)
        }}
      />
      {guest && !assignment[guest] && <p className="nothing">Not seated yet. Generate again to include them.</p>}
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
      <button type="button" className="secondary wide" onClick={() => download('seating-plan.csv', rosterCsv(assignment, guests))}>
        <Download size={16} aria-hidden /> Download guest list with tables
      </button>
    </section>
  )
}
