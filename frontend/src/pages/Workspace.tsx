import { PresentationButton } from '../components/PresentationButton'
import { remember } from '../lib/recent'
import { Navigation, useStepScroll } from '../lib/navigation'
import { Armchair, ArrowLeft, Check, CloudAlert, LayoutGrid, Pencil, Scale, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { EventForm } from '../components/EventForm'
import { Spinner } from '../components/ui'
import { loadEvent, solve } from '../lib/api'
import { places, sameSolverInput, type WeddingEvent } from '../lib/event'
import { EventDoc, type Change, type SaveState } from '../lib/eventDoc'
import { GuestsStep } from './GuestsStep'
import { HallStep } from './HallStep'
import { RulesStep } from './RulesStep'
import { SeatingStep, type Run } from './SeatingStep'

const STEPS = [
  { key: 'hall', label: 'Hall', icon: LayoutGrid },
  { key: 'guests', label: 'Guests', icon: Users },
  { key: 'rules', label: 'Rules', icon: Scale },
  { key: 'seating', label: 'Seating', icon: Armchair },
] as const

type StepKey = (typeof STEPS)[number]['key']

function progress(event: WeddingEvent): Record<StepKey, { note: string; done: boolean }> {
  const rules = event.together.length + event.apart.length + Object.keys(event.locks ?? {}).length
  const { seating } = event
  return {
    hall: { note: `${event.tables.length} tables, ${places(event.tables)} places`, done: event.tables.length > 0 },
    guests: { note: event.guests.length ? `${event.guests.length} guests` : 'None yet', done: event.guests.length > 0 },
    rules: { note: rules ? `${rules} ${rules === 1 ? 'rule' : 'rules'}` : 'Optional', done: rules > 0 },
    seating: {
      note: !seating ? 'Not generated' : seating.stale ? 'Out of date' : `${Object.keys(seating.assignment).length} seated`,
      done: !!seating && !seating.stale,
    },
  }
}

export function Workspace({ id, step }: { id: string; step?: string }) {
  const [doc, setDoc] = useState<EventDoc | null>(null)
  const [error, setError] = useState('')

  const load = useCallback(
    () =>
      loadEvent(id).then(
        ({ rev, event }) => setDoc(new EventDoc(id, rev, event)),
        (e: Error) => setError(e.message),
      ),
    [id],
  )
  const reload = () => {
    setError('')
    setDoc(null)
    void load()
  }

  useEffect(() => void load(), [load])

  if (error)
    return (
      <main className="page">
        <div className="notice error" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary small" onClick={reload}>Reload event</button>
          <a href="#/">All events</a>
        </div>
      </main>
    )
  if (!doc) return <p className="page-note" role="status"><Spinner /> Opening your event…</p>
  return <OpenEvent doc={doc} step={STEPS.find((s) => s.key === step)?.key ?? 'hall'} onReload={reload} />
}

function OpenEvent({ doc, step, onReload }: { doc: EventDoc; step: StepKey; onReload: () => void }) {
  const { event, save } = useSyncExternalStore(doc.subscribe, doc.get)
  const [editing, setEditing] = useState(false)
  const [undo, setUndo] = useState<{ label: string; before: WeddingEvent; after: WeddingEvent } | null>(null)
  const { run, generate } = useSolver(doc)
  const main = useRef<HTMLElement>(null)
  const first = useRef(true)
  const [memory] = useState(() => new Map<string, unknown>())
  useStepScroll(step)
  useEffect(() => remember(doc.id, step), [doc, step])

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (doc.get().save === 'saved') return
      void doc.flush()
      e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      void doc.flush()
    }
  }, [doc])

  useEffect(() => {
    document.title = `${STEPS.find((s) => s.key === step)!.label} · ${event.name} · SeatMap`
  }, [step, event.name])

  useEffect(() => {
    // Move keyboard and screen-reader users to the new step, but not on first load.
    if (first.current) first.current = false
    else main.current?.focus({ preventScroll: true })
  }, [step])

  /** An edit that removes something, with a chance to take it back. */
  const updateWithUndo = useCallback(
    (label: string, change: Change) => {
      const before = doc.get().event
      doc.update(change)
      setUndo({ label, before, after: doc.get().event })
    },
    [doc],
  )

  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), 7000)
    return () => clearTimeout(t)
  }, [undo])

  const notes = progress(event)
  const date = new Date(`${event.date}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
  const props = { event, update: doc.update, updateWithUndo }

  return (
    <>
      <div className="event-bar">
        <div className="event-head">
          <a className="back" title="All events" href="#/"><ArrowLeft size={17} aria-hidden /> <span>All events</span></a>
          <div className="event-title">
            <h1 title={event.name}>{event.name}</h1>
            <button type="button" className="icon-button" title="Edit event details" aria-label="Edit event details" onClick={() => setEditing(true)}>
              <Pencil size={16} aria-hidden />
            </button>
          </div>
          <p className="muted">{[date, event.venue].filter(Boolean).join(' · ')}</p>
          {step === 'seating' && <PresentationButton />}
          <SaveStatus state={save} onRetry={doc.flush} />
        </div>

        <nav className="steps" aria-label="Event steps">
          <span className="step-progress">Step {STEPS.findIndex((item) => item.key === step) + 1} of {STEPS.length} <b>{STEPS.find(item => item.key === step)?.label}</b></span>
          <ol>
            {STEPS.map(({ key, label, icon: Icon }) => (
              <li key={key}>
                <a href={`#/events/${doc.id}/${key}`} aria-current={key === step ? 'step' : undefined}>
                  <span className={`step-icon${notes[key].done ? ' done' : ''}`}>
                    {notes[key].done ? <Check size={18} aria-hidden /> : <Icon size={18} aria-hidden />}
                  </span>
                  <span className="step-label">
                    {label}
                    <small>{key === 'seating' && run.state === 'solving' ? 'Working…' : notes[key].note}</small>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      {save === 'conflict' && (
        <div className="notice error" role="alert">
          <p>This event was changed in another window, so your latest edits here were not saved.</p>
          <button type="button" className="secondary small" onClick={onReload}>Load the latest version</button>
        </div>
      )}

      <Navigation.Provider value={memory}>
      <main ref={main} tabIndex={-1} className="step-page">
        {step === 'hall' && <HallStep {...props} nextHref={`#/events/${doc.id}/guests`} />}
        {step === 'guests' && <GuestsStep {...props} nextHref={`#/events/${doc.id}/rules`} />}
        {step === 'rules' && <RulesStep {...props} nextHref={`#/events/${doc.id}/seating`} />}
        {step === 'seating' && <SeatingStep eventId={doc.id} savedRev={save === 'saved' ? doc.revision : null} event={event} run={run} generate={generate} update={doc.update} base={`#/events/${doc.id}`} />}
      </main>

      </Navigation.Provider>
      <div className="toast-area" role="status">
        {undo && undo.after === event && (
          <div className="toast">
            {undo.label}
            <button
              type="button"
              onClick={() => {
                doc.update(() => undo.before)
                setUndo(null)
              }}
            >
              Undo
            </button>
          </div>
        )}
      </div>

      {editing && (
        <EventForm
          title="Event details"
          action="Save details"
          initial={event}
          onClose={() => setEditing(false)}
          onSubmit={(details) => {
            doc.update((e) => ({ ...e, ...details }))
            setEditing(false)
          }}
        />
      )}
    </>
  )
}

function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  return (
    <p className={`save-state ${state}`} role="status">
      {state === 'saved' && <><Check size={16} aria-hidden /> All changes saved</>}
      {state === 'saving' && <><Spinner /> Saving…</>}
      {state === 'conflict' && <><CloudAlert size={16} aria-hidden /> Not saved</>}
      {state === 'failed' && (
        <>
          <CloudAlert size={16} aria-hidden /> Not saved
          <button type="button" className="link" onClick={onRetry}>Retry saving</button>
        </>
      )}
    </p>
  )
}

/** Runs live here, above the steps, so leaving the Seating step does not cancel one. */
function useSolver(doc: EventDoc) {
  const [run, setRun] = useState<Run>({ state: 'idle' })
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const revealed = useRef(false)
  const generate = useCallback(async (baseVersion?: number) => {
    abort.current?.abort()
    const { signal } = (abort.current = new AbortController())
    const sent = doc.get().event
    const started = Date.now()
    setRun({ state: 'solving', started })
    try {
      const result = await solve(doc.id, sent, signal, baseVersion)
      if ((result.status === 'optimal' || result.status === 'feasible') && result.assignment) {
        const { status, assignment } = result
        const seconds = Math.round((Date.now() - started) / 100) / 10
        // Edits made while it ran mean this seating already needs another look.
        doc.update((now) => ({ ...now, seating: {
          status, assignment, seconds, stale: !sameSolverInput(sent, now),
          moves: result.moves, solveSeconds: result.solve_seconds, hardRuleViolations: result.hard_rule_violations,
          baseVersion, minimumMovesProven: result.minimum_moves_proven,
          score: result.score, baseline: result.baseline,
        } }))
        setRun({ state: 'idle', fresh: !revealed.current })
        revealed.current = true
      } else if (result.status === 'infeasible')
        setRun({ state: 'blocked', messages: result.messages, fixes: result.fixes, input: sent })
      else setRun({ state: 'failed', message: result.messages[0] ?? 'The solver ran out of time before finding a seating. Try again.' })
    } catch (e) {
      if (!signal.aborted) setRun({ state: 'failed', message: (e as Error).message })
    }
  }, [doc])

  return { run, generate }
}
