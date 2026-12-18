import type { Publication } from '../lib/event'
import { useState } from 'react'
import { download } from '../lib/download'
import { findGuests, rosterCsv } from '../lib/plan'

export function PublishedRoster({ plan }: { plan: Publication }) {
  const [query, setQuery] = useState('')
  const matches = findGuests(query, plan.guests, plan.assignment)
  return (
    <section className="card" aria-labelledby="usher-title">
      <h2 id="usher-title">Usher roster</h2>
      <p role="status">Published v{plan.version} · {plan.guests.length} guests</p>
      <label htmlFor="usher-search">Find a published guest</label>
      <input id="usher-search" className="input" type="search" value={query}
        onChange={(e) => setQuery(e.target.value)} />
      {query.trim() && (
        <div aria-live="polite">
          {matches.length ? <ul>{matches.map(({ guest, table }) =>
            <li key={guest.id}>{guest.name} · {table}</li>)}</ul> : <p><span>No matching published guest.</span> Try a shorter name or check whether the latest RSVP has been published.</p>}
        </div>
      )}
      <button type="button" className="secondary wide" onClick={() =>
        download(`seatmap-published-v${plan.version}.csv`, rosterCsv(plan.assignment, plan.guests))
      }>Download published roster</button>
    </section>
  )
}
