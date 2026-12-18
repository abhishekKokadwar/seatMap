import { useState, type FormEvent } from 'react'
import { MAX_GUESTS, type Details } from '../lib/event'
import { Dialog, Spinner } from './ui'

function problem(input: HTMLInputElement) {
  if (input.name === 'name' && !input.value.trim()) return 'Enter an event name, such as Asha and Ravi.'
  if (input.name === 'date' && !input.validity.valid) return 'Choose a complete date from the calendar.'
  if (input.name === 'expected' && !input.validity.valid) return 'Enter a whole number from 1 to ' + MAX_GUESTS + '.'
  return ''
}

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

  const [issues, setIssues] = useState<Record<string, string>>({})
  function field(name: string) {
    const check = (input: HTMLInputElement) => {
      const message = problem(input)
      setIssues(old => ({ ...old, [name]: message }))
    }
    return {
      'aria-invalid': !!issues[name],
      'aria-describedby': [name === 'expected' && 'expected-hint', issues[name] && name + '-issue'].filter(Boolean).join(' ') || undefined,
      onBlur: (e: React.FocusEvent<HTMLInputElement>) => check(e.currentTarget),
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => { if (issues[name]) check(e.currentTarget) },
    }
  }
  const issue = (name: string) => issues[name] && (
    <small id={name + '-issue'} className="form-error" role="alert">{issues[name]}</small>
  )
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key) ?? '').trim()
    for (const input of e.currentTarget.querySelectorAll('input')) {
      const message = problem(input)
      if (message) {
        setIssues(old => ({ ...old, [input.name]: message }))
        input.focus()
        return
      }
    }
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
      <form noValidate className="dialog-body" onSubmit={submit}>
        <div className="field">
          <label htmlFor="event-name">Event name</label>
          <input id="event-name" name="name" className="input" defaultValue={initial?.name} maxLength={100} placeholder="e.g. Asha and Ravi’s reception" required {...field('name')} />
          {issue('name')}
        </div>
        <div className="field-pair">
          <div className="field">
            <label htmlFor="event-date">Date</label>
            <input id="event-date" name="date" type="date" className="input" defaultValue={initial?.date} required {...field('date')} />
            {issue('date')}
          </div>
          {askGuests && (
            <div className="field">
              <label htmlFor="event-expected">Guests expected</label>
              <input id="event-expected" name="expected" type="number" min={1} max={MAX_GUESTS} className="input" defaultValue={100} required {...field('expected')} />
              {issue('expected')}
              <small id="expected-hint" className="muted">Enter 1 to {MAX_GUESTS} guests. We start you with tables of 10. You can change them next.</small>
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
