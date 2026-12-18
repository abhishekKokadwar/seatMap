import { FileUp, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { remainingPlaces } from '../lib/plan'
import { MAX_GUESTS, type Guest, type Table } from '../lib/event'
import { parseGuests } from '../lib/importGuests'
import { NEEDS } from '../lib/needs'
import { PhotoReader } from './PhotoReader'
import { Dialog } from './ui'

const EXAMPLE = 'Kamla Mehta, Mehta, no draught\nRaj Mehta, Mehta\nHarish Kapoor, Kapoor, wheelchair, likes warmth'

type Props = {
  existing: Guest[]
  onImport: (guests: Guest[]) => void
  onClose: () => void
  rsvp?: { tables: Table[]; version: number; compare: (guests: Guest[]) => void }
}

export function ImportDialog({ existing, onImport, onClose, rsvp }: Props) {
  const [text, setSource] = useState('')
  const [reviewed, setReviewed] = useState(false)
  function setText(value: string) {
    setSource(value)
    setReviewed(false)
  }
  const { guests, duplicates, repeated, unknown } = useMemo(() => parseGuests(text, existing), [text, existing])
  const room = rsvp && remainingPlaces(rsvp.tables, [...existing, ...guests])
  const tooMany = existing.length + guests.length > MAX_GUESTS

  const blocked = !guests.length || tooMany || (duplicates > 0 && !reviewed)

  return (
    <Dialog drawer={!!rsvp} title={rsvp ? 'Late RSVP' : 'Paste or upload guests'} onClose={onClose}>
      <div className="dialog-body">
        {room && rsvp && (
          <section className="rsvp-room" aria-label="Hall capacity" aria-live="polite">
            <strong>{existing.length + guests.length} confirmed</strong>
            <span>Ushers see v{rsvp.version} until you publish.</span>
            <div>
              <span className={room.seats < 0 ? 'warn-text' : ''}>
                {Math.abs(room.seats)} ordinary {Math.abs(room.seats) === 1 ? 'seat' : 'seats'} {room.seats < 0 ? 'short' : 'free'}
              </span>
              <span className={room.spaces < 0 ? 'warn-text' : ''}>
                {Math.abs(room.spaces)} wheelchair {Math.abs(room.spaces) === 1 ? 'space' : 'spaces'} {room.spaces < 0 ? 'short' : 'free'}
              </span>
            </div>
          </section>
        )}
        <div className="field">
          <label htmlFor="guest-text">One guest per line: name, family, needs</label>
          <textarea
            id="guest-text"
            className="input"
            rows={rsvp ? 4 : 7}
            placeholder={EXAMPLE}
            aria-describedby="guest-help"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <p id="guest-help" className="muted small-text">
            Needs can be: wheelchair, step-free, warm, no draught, likes warmth. Rows copied from Excel work too.
          </p>
        </div>
        <label className="button secondary file">
          <FileUp size={18} aria-hidden /> Choose a CSV file
          <input
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              if (file) setText(await file.text())
            }}
          />
        </label>
        {import.meta.env.VITE_BEDROCK_IMPORT === 'true' && <PhotoReader text={text} onText={setText} />}

        {text.trim() && (
          <section className="import-preview" aria-live="polite">
            <h3>{guests.length} new {guests.length === 1 ? 'guest' : 'guests'} found</h3>
            <ul>
              {guests.slice(0, 5).map((g) => (
                <li key={g.id}>
                  <strong>{g.name}</strong>
                  <span>{[g.household, ...NEEDS.filter((n) => g[n.key]).map((n) => n.label)].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
              {guests.length > 5 && <li className="muted">and {guests.length - 5} more</li>}
            </ul>
            {duplicates > 0 && (
              <div className="duplicate-review">
                <p>Possible duplicates: {repeated.join(', ')}. Every row is kept. Remove accidental copies above or confirm they are separate guests.</p>
                <label>
                  <input type="checkbox" checked={reviewed} onChange={e => setReviewed(e.target.checked)} />
                  Keep all repeated names as separate guests
                </label>
              </div>
            )}
            {unknown.length > 0 && (
              <p className="warn-text">
                <TriangleAlert size={16} aria-hidden />
                <span>
                  Not understood, so left out: {unknown.slice(0, 5).join(', ')}
                  {unknown.length > 5 && ` and ${unknown.length - 5} more`}
                </span>
              </p>
            )}
            {tooMany && <p className="form-error" role="alert">That would go over {MAX_GUESTS} guests, the most one event can have.</p>}
          </section>
        )}
        <div className="import-actions">
          {rsvp && (
            <button type="button" className="primary wide" disabled={blocked} onClick={() => rsvp.compare(guests)}>
              Add &amp; Compare
            </button>
          )}
          <button type="button" className={rsvp ? 'secondary wide' : 'primary wide'} disabled={blocked} onClick={() => onImport(guests)}>
            {guests.length ? `Add ${guests.length} ${guests.length === 1 ? 'guest' : 'guests'}` : 'Add guests'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
