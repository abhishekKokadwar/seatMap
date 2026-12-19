import { useState } from 'react'
import type { Table, WeddingEvent } from '../lib/event'
import { capacityFix } from '../lib/recovery'
import './recovery.css'

export function CapacityRecovery({ event, ready, retry }: {
  event: WeddingEvent
  ready: boolean
  retry: (table: Table) => void
}) {
  const [id, select] = useState('')
  const fix = capacityFix(event)
  if (!fix) return null
  const table = fix.options.find(t => t.id === id)
  return (
    <div className="capacity-recovery">
      <strong>Add {fix.label}</strong>
      <label>Which table has the venue approved?
        <select value={id} onChange={e => select(e.target.value)}>
          <option value="">Select a confirmed table</option>
          {fix.options.map(t => {
            const before = t.seats + t.wheelchair_spaces
            return <option key={t.id} value={t.id}>{t.id} - {before} to {before + fix.spaces + fix.seats} places</option>
          })}
        </select>
      </label>
      <p>Retrying saves the hall change and checks every rule again. The published roster stays unchanged.</p>
      <button type="button" className="secondary" disabled={!table || !ready}
        onClick={() => table && retry({
          ...table, seats: table.seats + fix.seats, wheelchair_spaces: table.wheelchair_spaces + fix.spaces,
        })}>
        {table ? 'Update ' + table.id + ' and retry' : 'Update hall and retry'}
      </button>
      {!ready && <small>Wait for changes to save and the roster to load before retrying.</small>}
    </div>
  )
}
