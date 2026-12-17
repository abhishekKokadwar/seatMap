import type { Publication } from '../lib/event'
﻿import { useEffect, useState } from 'react'
import { loadPublished, publishPlan } from '../lib/api'
import { download } from '../lib/download'
import { findGuests, rosterCsv } from '../lib/plan'

type Props = { eventId: string; revision: number | null; ready: boolean }

export function PublishedRoster({ eventId, revision, ready }: Props) {
  const [plan, setPlan] = useState<Publication | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    loadPublished(eventId, controller.signal)
      .then(({ publication }) => { if (!controller.signal.aborted) setPlan(publication) })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [eventId, attempt])

  async function publish() {
    if (revision === null || !ready || loading) return
    setLoading(true)
    try {
      setPlan((await publishPlan(eventId, revision)).publication)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  const matches = plan ? findGuests(query, plan.guests, plan.assignment) : []
  return (
    <section className="card" aria-labelledby="usher-title">
      <h2 id="usher-title">Usher roster</h2>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" className="secondary" onClick={() => {
            setError('')
            setLoading(true)
            setAttempt((n) => n + 1)
          }}>Check published roster again</button>
        </>
      ) : plan ? (
        <>
          <p role="status">Published v{plan.version} · {plan.guests.length} guests</p>
          <label htmlFor="usher-search">Find a published guest</label>
          <input id="usher-search" className="input" type="search" value={query}
            onChange={(e) => setQuery(e.target.value)} />
          {query.trim() && (
            <div aria-live="polite">
              {matches.length ? <ul>{matches.map(({ guest, table }) =>
                <li key={guest.id}>{guest.name} · {table}</li>)}</ul> : <p>No matching published guest.</p>}
            </div>
          )}
          <button type="button" className="secondary wide" onClick={() =>
            download(`seatmap-published-v${plan.version}.csv`, rosterCsv(plan.assignment, plan.guests))
          }>Download published roster</button>
        </>
      ) : (
        <>
          <p className="muted">Publish a saved seating plan to make its names and tables available for lookup and download.</p>
          <button type="button" className="primary wide" disabled={loading || !ready || revision === null}
            onClick={publish}>Publish plan</button>
        </>
      )}
    </section>
  )
}
