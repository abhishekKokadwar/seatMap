import type { Publication } from '../lib/event'
import { useState } from 'react'
import { download } from '../lib/download'
import { findGuests, rosterCsv } from '../lib/plan'

export function PublishedRoster({ plan }: { plan: Publication }) {
  const [query, setQuery] = useState('')
  const matches = findGuests(query, plan.guests, plan.assignment)
  return (
    <section className="dialog-body roster" aria-label="Usher roster">
      <p className="muted">Live assignments only. Unpublished changes stay private.</p>
      <p role="status">Published v{plan.version} · {plan.guests.length} guests</p>
      <label htmlFor="usher-search">Find a published guest</label>
      <input id="usher-search" className="input" type="text" role="searchbox" inputMode="search" autoFocus value={query}
        onChange={(e) => setQuery(e.target.value)} />
      {query.trim() && (
        <div aria-live="polite">
          {matches.length ? <ul>{matches.map(({ guest, table }) =>
            <li key={guest.id}>{guest.name} · {table}</li>)}</ul> : <p><span>No matching published guest.</span> Try a shorter name or check whether the latest RSVP has been published. <button type="button" className="link" onClick={() => setQuery('')}>Clear search</button></p>}
        </div>
      )}
      <button type="button" className="secondary wide" onClick={() =>
        download(`seatmap-published-v${plan.version}.csv`, rosterCsv(plan.assignment, plan.guests))
      }>Download published roster</button>
    </section>
  )
}
