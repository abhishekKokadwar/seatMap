import { CapacityRecovery } from '../components/CapacityRecovery'
import type { Overlay } from '../lib/overlays'
import { ReplanImpact } from '../components/ReplanImpact'
import { explainMove } from '../lib/explainMove'
import { useRemembered } from '../lib/navigation'
import { Check, CircleAlert, CircleCheck, Lock, RefreshCw, Sparkles, TriangleAlert, UserPlus, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { GuestChanges } from '../components/GuestChanges'
import { ImportDialog } from '../components/ImportDialog'
import { GuestPicker } from '../components/GuestPicker'
import { Hall, HallLegend } from '../components/Hall'
import { Quality } from '../components/Quality'
import { Dialog, Spinner } from '../components/ui'
import { usePublication } from '../lib/usePublication'
import { PublishedRoster } from '../components/PublishedRoster'
import { places, sameSolverInput, wishes, type Assignment, type Guest, type WeddingEvent } from '../lib/event'
import { useHallWidth } from '../lib/hallWidth'
import { NEEDS } from '../lib/needs'
import { withLinks, type Link } from '../lib/links'
import { applyFix, type Fix } from '../lib/fixes'
import { ClashFixes } from '../components/ClashFixes'

import { countSeated, diff, filterTables, moveProof, type TableFilter } from '../lib/plan'
import type { Change } from '../lib/eventDoc'

export type Run =
  | { state: 'idle'; fresh?: boolean }
  | { state: 'solving'; started: number }
  | { state: 'blocked'; messages: string[]; fixes?: Fix[]; input: WeddingEvent }
  | { state: 'failed'; message: string }

type Props = { eventId: string; savedRev: number | null; event: WeddingEvent; run: Run; generate: (version?: number) => void; update: (change: Change) => void; base: string }

const TABLE_FILTERS: { id: TableFilter; label: string }[] = [
  { id: 'warm', label: 'Warm' },
  { id: 'wheelchair', label: 'Wheelchair space available' },
  { id: 'openSeats', label: 'Open seats' },
]

const wideScreen = () => window.matchMedia?.('(min-width: 1200px)')
const hasComparisonSpace = () => wideScreen()?.matches ?? false
function watchComparisonSpace(update: () => void) {
  const query = wideScreen()
  query?.addEventListener('change', update)
  return () => query?.removeEventListener('change', update)
}

export function SeatingStep({ eventId, savedRev, update, event, run, generate, base }: Props) {
  const { plan, publishing, loading, error, retry, publish, confirmed } = usePublication(eventId)
  const [selectedFilters, setFilters] = useRemembered<ReadonlySet<TableFilter>>('tableFilters', new Set())
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [onlyChanges, setOnlyChanges] = useState(false)
  const [rosterOpen, setRosterOpen] = useState(false)
  const [addingGuests, setAddingGuests] = useState(false)
  const [reviewed, setReviewed] = useRemembered('reviewedPreview', false)
  const [overview, setOverview] = useState(hasComparisonSpace)
  const [overlay, setOverlay] = useRemembered<Overlay>('seatingOverlay', 'seating')
  const [view, setView] = useState<'published' | 'preview' | 'compare'>('compare')
  const wide = useSyncExternalStore(watchComparisonSpace, hasComparisonSpace)
  const [changeId, setChangeId] = useState<string | null>(null)
  const { seating, guests, tables } = event
  const [manualTable, setManualTable] = useRemembered<string | null>('inspectedTable', null)
  const [guestId, setGuestId] = useState<string | null>(null)
  const details = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const [hallBox, width] = useHallWidth()
  const setMap = useCallback((node: HTMLDivElement | null) => {
    mapRef.current = node
    hallBox(node)
  }, [hallBox])
  const solving = run.state === 'solving'
  const assignment = seating?.assignment ?? {}
  const current = !!seating && !seating.stale
  const blocked = run.state === 'blocked' && sameSolverInput(run.input, event) ? run.messages : null
  const preview = plan && current && seating.baseVersion === plan.version && !solving
  const changes = preview ? diff(plan.assignment, assignment) : null
  const publishedView = !!preview && view === 'published'
  const comparing = !!preview && wide && view === 'compare'
  const shownAssignment = publishedView ? plan.assignment : assignment
  const missingNeeds = (publishedView || comparing) && plan.guests.some((g) => g.wheelchair === undefined)
  const filters = missingNeeds
    ? new Set([...selectedFilters].filter((id) => id === 'warm'))
    : selectedFilters
  const publishedGuests = useMemo(() => {
    const byId = new Map(guests.map(g => [g.id, g]))
    return plan?.guests.map(entry => ({
      household: '', needs_warm: false, needs_draught_free: false,
      needs_accessible: false, prefers_warm: false,
      ...byId.get(entry.id),
      ...entry,
      wheelchair: entry.wheelchair ?? false,
    })) ?? []
  }, [guests, plan])
  const shownGuests = publishedView ? publishedGuests : guests
  const inspected = preview && changeId !== null ? changeId : null
  const movement = changes?.moved.find(move => move.id === inspected)
  const reasons = movement && plan ? explainMove(event, plan.assignment, assignment, movement) : []
  const from = inspected ? plan?.assignment[inspected] : undefined
  const to = inspected ? assignment[inspected] : undefined
  const inspectedTables = [...new Set([from, to].filter(
    (id): id is string => tables.some((t) => t.id === id),
  ))]
  const guest = shownGuests.find((g) => g.id === (inspected ?? guestId))
  const guestTable = guest && tables.find((t) => t.id === shownAssignment[guest.id])?.id
  const locatedTable = inspected ? undefined : guestTable
  const table = inspected || guest ? guestTable ?? null : manualTable
  useEffect(() => {
    if (details.current) details.current.scrollTop = 0
  }, [table, preview, solving, inspected])
  const seated = shownGuests.filter((g) => shownAssignment[g.id]).length
  const names = new Map([...(plan?.guests ?? []), ...guests].map((g) => [g.id, g.name]))
  const arrivals: Record<string, number> = {}
  for (const id of changes?.added ?? []) {
    const destination = assignment[id]
    arrivals[destination] = (arrivals[destination] ?? 0) + 1
  }
  const moves = (changes?.moved ?? [])
    .filter((move) => tables.some((t) => t.id === move.from))
    .map((move) => ({ ...move, name: names.get(move.id) ?? move.id }))
  const previousChanges = changes && plan
    ? [...changes.moved.map((move) => move.from), ...changes.removed.map((id) => plan.assignment[id])]
    : []
  const nextChanges = [...(changes?.moved ?? []).map((move) => move.to), ...Object.keys(arrivals)]
  const focus = [...new Set([...previousChanges, ...nextChanges])].filter((id) => tables.some((t) => t.id === id))
  const reveal = !!preview && !reviewed && !inspected && !locatedTable && !overview
  const changedOnly = !!preview && onlyChanges
  const filterCount = filters.size + Number(changedOnly)
  function matching(roster: Guest[], seats: Assignment) {
    const eligible = filters.size ? filterTables(tables, countSeated(roster, seats), filters) : undefined
    return changedOnly ? new Set(focus.filter(id => !eligible || eligible.has(id))) : eligible
  }
  const publishedMatches = comparing ? matching(publishedGuests, plan.assignment) : undefined
  const matches = matching(shownGuests, shownAssignment)
  const camera = matches || locatedTable || overview ? null : inspected ? inspectedTables : focus
  const unchanged = changes && plan ? plan.guests.length - changes.moved.length - changes.removed.length : 0

  const publishHint = error ? 'Check the published roster again before publishing.'
    : publishing ? 'Updating the live roster...'
    : loading ? 'Checking the published roster...'
    : !current ? 'Generate a current seating plan before publishing.'
    : savedRev === null ? 'Wait for all changes to save before publishing.' : ''
  function toggleFilter(id: TableFilter) {
    setFilters((currentFilters) => {
      const next = new Set(currentFilters)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function inspect(id: string) {
    setGuestId(null)
    setManualTable(null)
    setOnlyChanges(false)
    setOverview(false)
    setFilters(new Set())
    setChangeId(changeId === id ? null : id)
    if (changeId !== id) {
      if (changes?.moved.some(move => move.id === id)) {
        requestAnimationFrame(() => details.current?.querySelector('.move-reason')?.scrollIntoView?.({ block: 'nearest' }))
      } else mapRef.current?.scrollIntoView?.({ block: 'center' })
    }
  }

  function startPlan() {
    setOnlyChanges(false)
    setOverview(wide)
    setManualTable(null)
    setGuestId(null)
    setChangeId(null)
    setView('compare')
    generate(plan?.version)
  }

  function addGuests(arrivals: Guest[], links: Link[] = []) {
    update((now) => withLinks({ ...now, guests: [...now.guests, ...arrivals] }, links))
    setAddingGuests(false)
  }

  function discard() {
    if (!plan) return
    setManualTable(null)
    setChangeId(null)
    setView('compare')
    update((now) => ({
      ...now,
      seating: { status: 'feasible', assignment: plan.assignment, stale: true, seconds: 0 },
    }))
  }

  return (
    <>
      {plan && confirmed === plan.version && (
        <div className="toast-area" role="status">
          <div className="toast published-confirmation">
            <CircleCheck size={20} aria-hidden />
            <span>Plan v{plan.version} published. Ushers can find {plan.guests.length} {plan.guests.length === 1 ? 'guest' : 'guests'} now.</span>
          </div>
        </div>
      )}
      {plan && (
        <section className="published-bar" aria-label="Published plan">
          <div className="published-status" role="status">
            <CircleCheck size={21} aria-hidden />
            <strong>Published v{plan.version}</strong>
            <span>Live for ushers &middot; {plan.guests.length} {plan.guests.length === 1 ? 'guest' : 'guests'}</span>
          </div>
          <button type="button" className="secondary small open-roster" aria-haspopup="dialog" onClick={() => setRosterOpen(true)}>
            <Users size={16} aria-hidden /> Usher roster
          </button>
          {changes && <div className="change-counts" aria-label="Seating changes">
            <span>+{changes.added.length} new</span>
            <span>{changes.moved.length} moved</span>
            {changes.removed.length > 0 && <span>{changes.removed.length} left</span>}
            <span>{unchanged} unchanged</span>
          </div>}
        </section>
      )}
      {rosterOpen && plan && (
        <Dialog title="Usher roster" drawer onClose={() => setRosterOpen(false)}>
          <PublishedRoster key={plan.version} plan={plan} />
        </Dialog>
      )}
      {addingGuests && plan && (
        <ImportDialog existing={guests} onClose={() => setAddingGuests(false)} onImport={addGuests}
          rsvp={{ tables, version: plan.version, compare: (rows, links) => {
            // EventDoc applies edits synchronously before generate reads the guest list.
            addGuests(rows, links)
            startPlan()
          } }} />
      )}
    <div className={preview ? "split seating-work comparing" : "split seating-work"} data-changes-only={changedOnly}
      onClickCapture={reveal ? () => setReviewed(true) : undefined}>
      <section className="card hall-card" aria-labelledby="plan-title">
        <div className="card-head">
          <h2 id="plan-title">{preview ? comparing ? 'Compare seating' : publishedView ? 'Live seating' : 'Proposed seating' : 'Seating plan'}</h2>
          {preview && (
            <button type="button" className="secondary small filter-toggle" aria-controls="table-filters"
              aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}>
              Filters{filterCount > 0 && ` (${filterCount})`}
            </button>
          )}
          {(inspectedTables.length > 0 || focus.length > 0) && !locatedTable && !matches && (
            <button className="ghost small" type="button" onClick={() => setOverview(!overview)}>
              {overview ? 'Zoom to changes' : 'Show whole hall'}
            </button>
          )}
          <p className="muted">{seating ? 'Click a table to see who sits there' : 'Seats fill in when you generate'}</p>
        </div>
        {preview && (
          <fieldset className="segmented seating-view">
            <legend>Compare plans</legend>
            <div>
              {wide && <label><input type="radio" name="seating-view" checked={comparing}
                onChange={() => setView('compare')} /><span>Side by side</span></label>}
              <label><input type="radio" name="seating-view" checked={publishedView}
                onChange={() => setView('published')} /><span>Published</span></label>
              <label><input type="radio" name="seating-view" checked={!publishedView && !comparing}
                onChange={() => setView('preview')} /><span>Preview</span></label>
            </div>
          </fieldset>
        )}
        <div id="table-filters" className="table-filters" data-expanded={filtersOpen}>
          <div className="pills" role="group" aria-label="Filter tables">
            {TABLE_FILTERS.map(({ id, label }) => (
              <button className="pill" key={id} type="button" aria-pressed={filters.has(id)}
                disabled={missingNeeds && id !== 'warm'}
                onClick={() => toggleFilter(id)}>{filters.has(id) && <Check size={15} aria-hidden />}{label}</button>
            ))}
            {preview && focus.length > 0 && (
              <button type="button" className="pill" aria-pressed={changedOnly} onClick={() => setOnlyChanges(!changedOnly)}>
                {changedOnly && <Check size={15} aria-hidden />} Show changes only
              </button>
            )}
            {matches && <button className="ghost small" type="button" onClick={() => {
              setOnlyChanges(false)
              setFilters(new Set())
            }}>Clear filters</button>}
          </div>
          <div role="status" className="muted small-text">
            {publishedMatches && matches
              ? `Published: ${publishedMatches.size} of ${tables.length} tables. Preview: ${matches.size} of ${tables.length} tables.`
              : matches && (matches.size
              ? `${matches.size} of ${tables.length} tables match`
              : 'No tables match. Clear a filter to see more tables.')}
          </div>
          {publishedView && <p className="muted small-text">Published assignments shown on the current hall layout.</p>}
          {inspected && (
            <p className="notice" role="status">
              {names.get(inspected)}: {from ?? 'New guest'} &rarr; {to ?? 'Departed'}
              {inspectedTables.length < new Set([from, to].filter(Boolean)).size && ' A table is missing from the current hall.'}
            </p>
          )}
          {missingNeeds && (
            <p className="muted small-text">This older plan did not record wheelchair needs. Seat availability filters are unavailable.</p>
          )}
          {publishedView && (filters.has('wheelchair') || filters.has('openSeats')) && (
            <p className="muted small-text">Availability uses published wheelchair needs and current table capacities.</p>
          )}
        </div>
        <div className={comparing ? 'map-area plan-pair' : 'map-area'}>
          {comparing && plan && (
            <section className="plan-pane live" aria-label="Published map">
              <header><strong>Live for ushers</strong><span>Published v{plan.version} &middot; {plan.guests.length} guests</span></header>
              <Hall overlay={overlay} capacityOnly={missingNeeds} setup={event.hall} width={width} tables={tables} guests={publishedGuests}
                assignment={plan.assignment} focus={camera} reveal={reveal}
                matchingTables={publishedMatches}
                selected={new Set(from ? [from] : [])}
                affectedTables={previousChanges} inspectedTables={inspectedTables}
                locatedTable={guestId ? plan.assignment[guestId] : undefined} />
            </section>
          )}
          <div ref={setMap} aria-label={preview ? (publishedView ? 'Published map' : 'Preview map') : undefined}
            role={preview ? 'region' : undefined} className={preview ? 'plan-pane ' + (publishedView ? 'live' : 'draft') : undefined}>
            {preview && <header><strong>{publishedView ? 'Live for ushers' : 'Awaiting publication'}</strong>
              <span>{publishedView ? 'Published' : 'Preview'} v{plan.version + (publishedView ? 0 : 1)} &middot; {seated} guests</span></header>}
          <Hall
            overlay={overlay}
            capacityOnly={publishedView ? missingNeeds : !seating}
            zoomable={!wide}
            width={width}
            setup={event.hall}
            tables={tables}
            guests={shownGuests}
            assignment={shownAssignment}
            arrivals={publishedView ? undefined : arrivals}
            moves={publishedView ? undefined : inspected ? moves.filter((move) => move.id === inspected) : moves}
            inspectedTables={inspectedTables}
            matchingTables={matches}
            focus={camera}
            affectedTables={publishedView ? previousChanges : nextChanges}
            reveal={reveal}
            stagger={!plan && run.state === 'idle' && run.fresh}
            locatedTable={locatedTable}
            selected={new Set(table ? [table] : [])}
            onToggle={seating ? (id) => {
              setGuestId(null)
              setChangeId(null)
              setManualTable(table === id ? null : id)
            } : undefined}
            busy={solving}
          />
        </div>
        </div>
        <HallLegend tables={tables} overlay={overlay} onChange={setOverlay} also={preview && !publishedView ? 'changed' : 'taken'} />
      </section>

      <aside className="panel">
        <dl className="stats two">
          <div><dt>guests seated</dt><dd data-testid="seated">{`${seated} / ${shownGuests.length}`}</dd></div>
          <div><dt>{places(tables) - seated === 1 ? 'seat available' : 'seats available'}</dt><dd data-testid="available">{places(tables) - seated}</dd></div>
        </dl>

        {seating && !solving && (
          <GuestPicker label="Guest name" placeholder="Find a guest on the map" guests={shownGuests}
            value={guest?.id ?? null} onChange={(id) => { setGuestId(id); setChangeId(null); setManualTable(null) }} />
        )}
        <div ref={details} className="seat-details">
          {error && (
            <div role="alert" className="card">
              <p>{error}</p>
              <button type="button" className="secondary" onClick={retry}>Check published roster again</button>
            </div>
          )}
          {movement && reasons.length > 0 && (
            <section className="card move-reason" aria-labelledby="why-title">
              <h2 id="why-title">Why this move?</h2>
              <strong>{names.get(movement.id)} &middot; {movement.from} &rarr; {movement.to}</strong>
              <div role="status">
                {reasons.map(reason => <p key={reason}>{reason}</p>)}
              </div>
              {seating && changes && moveProof(changes, seating) && (
                <p className="muted small-text">
                  {changes.moved.length === 1
                    ? 'At least one guest had to move. Other choices may also work.'
                    : `At least ${changes.moved.length} guests had to move. Other combinations may also work.`}
                </p>
              )}
              <button className="link" type="button" onClick={() => inspect(movement.id)}>Back to changes</button>
            </section>
          )}
          {seating && !solving && (table || guest) && (
            <TableGuests locks={event.locks} tables={tables} guests={shownGuests} assignment={shownAssignment} table={table} guest={guest?.id ?? null}
              onShowTable={locatedTable ? () => {
                const marker = mapRef.current?.querySelector<SVGGElement>('.table.located')
                marker?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
                marker?.focus({ preventScroll: true })
              } : undefined} />
          )}
          {preview && changes && (
            <section className="card moment review" aria-label="Review changes">
              <ReplanImpact changes={changes} unchanged={unchanged} result={seating} />
              <GuestChanges changes={changes} before={plan.assignment} after={assignment}
                names={names} selected={inspected} onSelect={inspect} />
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
              {blocked && <Blocked messages={blocked} base={base} kept={!!seating}
                fixes={run.state === 'blocked' ? run.fixes : undefined}
                onFix={(rule) => { update((e) => applyFix(e, rule)); startPlan() }}>
                <CapacityRecovery event={event} ready={savedRev !== null && !loading && !error && !publishing}
                  retry={table => {
                    update(now => ({ ...now, tables: now.tables.map(t => t.id === table.id ? table : t) }))
                    startPlan()
                  }} />
              </Blocked>}
              {run.state === 'failed' && (
                <section className="card moment failed" role="alert">
                  <h2><TriangleAlert size={20} aria-hidden /> No seating this time</h2>
                  <p>{run.message}</p>
                </section>
              )}
              {seating?.stale && !blocked && (
                <div className="notice">
                  <CircleAlert size={18} aria-hidden />
                  <p>The hall, guests or rules changed since this plan was made. {plan ? 'Choose Replan & Compare to review the changes.' : 'Generate again to update it.'}</p>
                </div>
              )}
              {!seating && run.state === 'idle' && (
                <section className="card">
                  <h2>Ready to seat {guests.length} {guests.length === 1 ? 'guest' : 'guests'}</h2>
                  <p className="muted">SeatMap meets every rule and need first, then keeps as many families together as it can.</p>
                </section>
              )}
              {current && !publishedView && <Result event={event} />}
              {!plan && current && <button type="button" className="secondary wide" disabled={loading || !!error}
                onClick={startPlan}><RefreshCw size={18} aria-hidden /> Generate again</button>}
            </>
          )}

        </div>
        {plan && !preview && (
          <footer className="review-actions">
            {(solving || error || loading || !guests.length) && (
              <small>{solving ? 'Finding seats now.' : error ? 'Check the published roster again to continue.' : loading ? 'Checking the published roster...' : 'Add a guest before replanning.'}</small>
            )}
            <button type="button" className="secondary small" disabled={solving || loading || !!error}
              onClick={() => setAddingGuests(true)}>
              <UserPlus size={17} aria-hidden /> Late RSVP
            </button>
            <button type="button" className="primary small" disabled={solving || loading || !!error || !guests.length}
              onClick={startPlan}>
              <RefreshCw size={16} aria-hidden /> {run.state === 'failed' ? 'Retry replan' : 'Replan & Compare'}
            </button>
          </footer>
        )}
        {preview && (
          <footer className="review-actions">
            {publishHint && <small id="publish-hint">{publishHint}</small>}
            <button type="button" className="ghost discard" disabled={loading} onClick={discard}>Discard preview</button>
            <button type="button" className="primary" aria-describedby={publishHint ? 'publish-hint' : undefined} disabled={!!publishHint}
              onClick={() => publish(savedRev)}>{publishing ? <><Spinner /> Publishing...</> : `Publish v${plan.version + 1}`}</button>
          </footer>
        )}
        {!plan && !solving && guests.length > 0 && (
          <footer className="review-actions">
            {publishHint && <small id="publish-hint">{publishHint}</small>}
            {!current && (
              <button type="button" className="primary"
                disabled={loading || !!error}
                onClick={startPlan}>
                {run.state === 'failed' ? 'Retry generation' : seating
                  ? <><RefreshCw size={18} aria-hidden /> Generate again</>
                  : <><Sparkles size={18} aria-hidden /> Generate seating</>}
              </button>
            )}
            <button type="button" className={current ? 'primary' : 'secondary'} aria-describedby={publishHint ? 'publish-hint' : undefined} disabled={!!publishHint}
              onClick={() => publish(savedRev)}>{publishing ? <><Spinner /> Publishing...</> : 'Publish plan'}</button>
          </footer>
        )}
      </aside>
    </div>
    </>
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
      <p className="muted">AWS is checking the seating against your rules and guest needs.</p>
      <div className="bar indeterminate"><span /></div>
      <p className="muted small-text" aria-hidden>{Math.max(0, Math.round((now - started) / 1000))} s</p>
    </section>
  )
}

function Result({ event }: { event: WeddingEvent }) {
  const { assignment, seconds, status, score, baseline } = event.seating!
  const w = wishes(event, assignment)
  return (
    <section className="card moment result" role="status">
      <h2><CircleCheck size={22} aria-hidden /> Everyone has a seat</h2>
      <ul className="checks">
        <li>Every rule and need is met</li>
        {w.families > 0 && <li>{w.familiesTogether} of {w.families} families share one table</li>}
        {w.likeWarm > 0 && <li>{w.gotWarm} of {w.likeWarm} guests who like warmth have a warm table</li>}
      </ul>
      <Quality score={score} baseline={baseline} />
      <p className="muted small-text">
        {status === 'optimal' ? 'No better arrangement exists.' : 'Best arrangement found in the time allowed.'} Solved on AWS in {seconds} s.
      </p>
    </section>
  )
}

function Blocked({ messages, base, kept, fixes, onFix, children }: { messages: string[]; base: string; kept: boolean; fixes?: Fix[]; onFix: (rule: string) => void; children?: React.ReactNode }) {
  // With fix buttons, the "Fix: ..." lines would repeat them.
  const reasons = fixes?.length ? messages.filter((m) => !m.startsWith('Fix: ')) : messages
  return (
    <section className="card moment blocked" role="alert">
      <h2><CircleAlert size={22} aria-hidden /> These needs can’t all be met</h2>
      {reasons.length ? (
        reasons.map((m) => <p key={m} className="reason">{m}</p>)
      ) : (
        <p className="reason">Together, the rules and needs leave no valid seating. Try removing your newest rule.</p>
      )}
      <p>{kept && 'Your last seating plan is unchanged. '} {messages.some((m) => m.includes('wheelchair'))
        ? 'Check the wheelchair spaces with the venue and update the hall before retrying.'
        : 'Review the rules and hall before retrying.'}</p>
      {!!fixes?.length && <ClashFixes fixes={fixes} onFix={onFix} />}
      {children}
      <div className="pills">
        <a className="pill" href={`${base}/hall`}>Change the hall</a>
        <a className="pill" href={`${base}/guests`}>Change guests</a>
        <a className="pill" href={`${base}/rules`}>Change rules</a>
      </div>
    </section>
  )
}

type TableGuestsProps = {
  locks?: Assignment
  guests: WeddingEvent['guests']
  tables: WeddingEvent['tables']
  assignment: Assignment
  table: string | null
  guest: string | null
  onShowTable?: () => void
}

function TableGuests({ locks, guests, tables, assignment, table, guest, onShowTable }: TableGuestsProps) {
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
      {guest && !info && <p className="nothing" role="status">No table in this plan. Generate or replan to seat this guest.</p>}
      {onShowTable && <button type="button" className="secondary small" onClick={onShowTable}>Show {info?.id} on map</button>}
      {info && !here.length && <p className="nothing">This table is empty. Check guest needs or add a table lock in Rules.</p>}
      {info && (
        <ul className="table-guests" aria-label={`Guests at ${info.id}`}>
          {here.map((g) => (
            <li key={g.id} className={g.id === guest ? 'found' : ''}>
              <span>{g.name} {g.household && <small>{g.household}</small>}</span>
              <span className="need-icons">
                {locks?.[g.id] === info.id && <Lock size={16} role="img" aria-label="Locked to this table" />}
                {NEEDS.filter((n) => g[n.key]).map(({ key, icon: Icon, label }) => <Icon key={key} size={16} role="img" aria-label={label} />)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
