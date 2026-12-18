import { ArrowRight, CalendarPlus, CircleCheck, MapPin, Sparkles, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { EventForm } from '../components/EventForm'
import { Dialog, Spinner } from '../components/ui'
import { createEvent, deleteEvent, listEvents } from '../lib/api'
import { newEvent, type EventSummary } from '../lib/event'
import { recent } from '../lib/recent'
import { go } from '../lib/route'

const localToday = () => new Date().toLocaleDateString('en-CA') // yyyy-mm-dd

/** The first thing left to do, and where to do it. */
function nextStep(e: EventSummary): [string, string] {
  if (!e.guests) return ['hall', 'Set up the hall']
  return e.seated ? ['seating', 'View seating'] : ['seating', 'Generate seating']
}

export function Events() {
  const [events, setEvents] = useState<EventSummary[] | null>(null)
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [sampling, setSampling] = useState(false)
  const [removing, setRemoving] = useState<EventSummary | null>(null)

  const load = useCallback(
    () =>
      listEvents().then(
        (found) => {
          setEvents(found)
          setError('')
        },
        (e: Error) => setError(e.message),
      ),
    [],
  )

  useEffect(() => {
    document.title = 'Your events · SeatMap'
    void load()
  }, [load])

  const openSample = async () => {
    setSampling(true)
    try {
      const { sampleEvent } = await import('../lib/sample')
      go(`/events/${await createEvent(sampleEvent())}/hall`)
    } catch (e) {
      setError((e as Error).message)
      setSampling(false)
    }
  }

  const [visits] = useState(recent)
  const resume = visits.flatMap(({ id, step }) => {
    const event = events?.find(e => e.id === id)
    return event ? [{ event, step }] : []
  })
  const today = localToday()
  const upcoming = events?.filter((e) => e.date >= today) ?? []
  const past = events?.filter((e) => e.date < today).reverse() ?? []

  const sampleButton = (
    <button type="button" className="secondary" onClick={openSample} disabled={sampling}>
      {sampling ? <Spinner /> : <Sparkles size={18} aria-hidden />} Try the sample wedding
    </button>
  )

  return (
    <main className="page">
      <div className="page-head">
        <div>
          <h1>Your events</h1>
          <p className="muted">Set up the hall, add your guests, and let SeatMap find everyone a seat.</p>
        </div>
        <div className="actions">
          {sampleButton}
          <button type="button" className="primary" onClick={() => setCreating(true)}>
            <CalendarPlus size={18} aria-hidden /> New event
          </button>
        </div>
      </div>

      {resume.length > 0 && (
        <nav className="resume" aria-label="Recently opened">
          <strong>Continue planning</strong>
          {resume.map(({ event, step }) => (
            <a className="pill" key={event.id} href={`#/events/${event.id}/${step}`}>
              {event.name} <ArrowRight size={14} aria-hidden /> {step}
            </a>
          ))}
        </nav>
      )}

      {error && (
        <div className="notice error" role="alert">
          <p>{error}</p>
          <button type="button" className="secondary small" onClick={load}>Try again</button>
        </div>
      )}

      {!events && !error && (
        <div className="event-grid" role="status" aria-label="Loading your events">
          {[0, 1, 2].map((i) => <div key={i} className="event-card skeleton" />)}
        </div>
      )}

      {events?.length === 0 && (
        <section className="card empty">
          <h2>No events yet</h2>
          <p className="muted">Start your own, or open a ready-made wedding with 396 guests to see how it works.</p>
          <p className="muted small-text">Three steps: set up the hall, add guests, then generate seating.</p>
        </section>
      )}

      {[
        { title: 'Upcoming', list: upcoming },
        { title: 'Past', list: past },
      ].map(({ title, list }) =>
        list.length ? (
          <section key={title} className="event-section" aria-labelledby={`events-${title}`}>
            <h2 id={`events-${title}`}>{title}</h2>
            <ul className="event-grid">
              {list.map((e) => <EventCard key={e.id} event={e} onRemove={() => setRemoving(e)} />)}
            </ul>
          </section>
        ) : null,
      )}

      {creating && (
        <EventForm
          title="New event"
          action="Create event"
          askGuests
          onClose={() => setCreating(false)}
          onSubmit={async (details, expected) => go(`/events/${await createEvent(newEvent(details, expected))}/hall`)}
        />
      )}
      {removing && <DeleteDialog event={removing} onClose={() => setRemoving(null)} onDeleted={load} />}
    </main>
  )
}

function EventCard({ event, onRemove }: { event: EventSummary; onRemove: () => void }) {
  const date = new Date(`${event.date}T00:00`)
  const [step, label] = nextStep(event)
  return (
    <li className="event-card">
      <time dateTime={event.date}>
        <span>{date.toLocaleDateString('en-IN', { month: 'short' })}</span>
        <strong>{date.getDate()}</strong>
        <span>{date.getFullYear()}</span>
      </time>
      <div className="event-info">
        <h3><a href={`#/events/${event.id}/${step}`}>{event.name}</a></h3>
        {event.venue && <p><MapPin size={14} aria-hidden /> {event.venue}</p>}
        <p>{event.guests} guests · {event.tables} tables</p>
      </div>
      <footer>
        {event.seated && <CircleCheck size={16} aria-hidden className="ok" />}
        <span className="next">{label} <ArrowRight size={16} aria-hidden /></span>
        <button type="button" className="icon-button" aria-label={`Delete ${event.name}`} onClick={onRemove}>
          <Trash2 size={18} aria-hidden />
        </button>
      </footer>
    </li>
  )
}

function DeleteDialog({ event, onClose, onDeleted }: { event: EventSummary; onClose: () => void; onDeleted: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const remove = async () => {
    setBusy(true)
    try {
      await deleteEvent(event.id)
      await onDeleted()
      onClose()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <Dialog title={`Delete ${event.name}?`} onClose={onClose}>
      <div className="dialog-body">
        <p>Its hall, {event.guests} guests, rules and seating will be deleted. This cannot be undone.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="actions end">
          <button type="button" className="secondary" onClick={onClose}>Keep it</button>
          <button type="button" className="danger" onClick={remove} disabled={busy}>
            {busy && <Spinner />} Delete event
          </button>
        </div>
      </div>
    </Dialog>
  )
}
