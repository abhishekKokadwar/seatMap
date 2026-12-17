import { useState, type FormEvent } from 'react'
import type { Details } from '../lib/event'
import { Dialog, Spinner } from './ui'

type Props = {
  title: string
  action: string
  initial?: Details
  /** Ask for a guest estimate, to prepare enough tables. */
  askGuests?: boolean
  onSubmit: (details: Details, expectedGuests: number) => Promise<void> | void
  onClose: () => void
}

export function EventForm({ title, action, initial, askGuests = false, onSubmit, onClose }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim()
    if (!text('name')) return setError('Give the event a name.')
    setBusy(true)
    try {
      await onSubmit({ name: text('name'), date: text('date'), venue: text('venue') }, Number(text('expected')) || 100)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <form className="dialog-body" onSubmit={submit}>
        <div className="field">
          <label htmlFor="event-name">Event name</label>
          <input id="event-name" name="name" className="input" defaultValue={initial?.name} maxLength={100} placeholder="e.g. Asha and Ravi’s reception" required />
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor="event-date">Date</label>
            <input id="event-date" name="date" type="date" className="input" defaultValue={initial?.date} required />
          </div>
          {askGuests && (
            <div className="field">
              <label htmlFor="event-expected">Guests expected</label>
              <input id="event-expected" name="expected" type="number" min={1} max={1000} className="input" defaultValue={100} aria-describedby="expected-hint" required />
              <small id="expected-hint" className="muted">We start you with tables of 10. You can change them next.</small>
            </div>
          )}
        </div>
        <div className="field">
          <label htmlFor="event-venue">Venue <span className="optional">optional</span></label>
          <input id="event-venue" name="venue" className="input" defaultValue={initial?.venue} maxLength={200} placeholder="e.g. Lakeview Hall, Udaipur" />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary wide" disabled={busy}>{busy ? <><Spinner /> Saving…</> : action}</button>
      </form>
    </Dialog>
  )
}
