import example from '../demo/guestExample.json'
import { toLines } from '../lib/readList'
import { FileUp, TriangleAlert } from 'lucide-react'
import { useMemo, useState } from 'react'
import { remainingPlaces } from '../lib/plan'
import { MAX_GUESTS, type Guest, type Table } from '../lib/event'
import { importCounts, parseGuests } from '../lib/importGuests'
import { NEEDS } from '../lib/needs'
import { PhotoReader } from './PhotoReader'
import { FoundLinks } from './FoundLinks'
import { resolveLinks, type FoundLink, type Link } from '../lib/links'
import { Dialog } from './ui'

const EXAMPLE = 'Kamla Mehta, Mehta, no draught\nRaj Mehta, Mehta\nHarish Kapoor, Kapoor, wheelchair, likes warmth'

type Props = {
  existing: Guest[]
  onImport: (guests: Guest[], links: Link[]) => void
  onClose: () => void
  rsvp?: { tables: Table[]; version: number; compare: (guests: Guest[], links: Link[]) => void }
}

export function ImportDialog({ existing, onImport, onClose, rsvp }: Props) {
  const [exampleOpen, showExample] = useState(false)
  const gemini = import.meta.env.VITE_GEMINI_IMPORT === 'true'
  const [text, setSource] = useState('')
  const [reviewed, setReviewed] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [accepted, setAccepted] = useState(false)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  function setText(value: string) {
    showExample(false)
    setExpanded(false)
    setAccepted(false)
    setFileError('')
    setSource(value)
    setReviewed(false)
  }
  const { guests, duplicates, repeated, unknown, errors } = useMemo(() => parseGuests(text, existing), [text, existing])
  const counts = useMemo(() => importCounts(guests), [guests])
  const room = rsvp && remainingPlaces(rsvp.tables, [...existing, ...guests])
  const tooMany = existing.length + guests.length > MAX_GUESTS
  const [found, setFound] = useState<FoundLink[]>([])
  const { links, skipped } = useMemo(() => resolveLinks(found, guests, existing), [found, guests, existing])

  const blocked = reading || !guests.length || tooMany || errors.length > 0 || !!fileError ||
    (unknown.length > 0 && !accepted) || (duplicates > 0 && !reviewed)

  return (
    <Dialog drawer={!!rsvp} title={rsvp ? 'Late RSVP' : 'Paste or upload guests'} onClose={onClose}>
      <div className="dialog-body guest-import">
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
        <div className="import-source">
          <div className="field">
            <label htmlFor="guest-text">One guest per line: name, family, needs</label>
            <textarea
              id="guest-text"
              className="input"
              rows={rsvp ? 4 : 7}
              placeholder={EXAMPLE}
              aria-describedby="guest-help"
              readOnly={reading}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <p id="guest-help" className="muted small-text">
              Needs can be: wheelchair, step-free, warm, no draught, likes warmth. Rows copied from Excel work too.
            </p>
          </div>
          <div className="import-files">
            <label className="button secondary file">
              <FileUp size={18} aria-hidden /> Choose a CSV file
              <input
                type="file"
                disabled={reading}
                accept=".csv,.txt,text/csv,text/plain"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  e.target.value = ''
                  setReading(true)
                  try {
                    const source = await file.text()
                    setText(source)
                    if (!source.trim()) setFileError('The file is empty. Choose another file or paste the guest list.')
                  } catch {
                    setFileError('Could not read this file. Choose a UTF-8 CSV or paste the rows above.')
                  } finally {
                    setReading(false)
                  }
                }}
              />
            </label>
            <a className="link" href="/guest-template.csv" download>Download CSV template</a>
          </div>
          {fileError && <p role="alert" className="form-error">{fileError}</p>}
          {!rsvp && !reading && (!text || exampleOpen) && (
            <div className="photo-reader">
              {exampleOpen ? (
                <>
                  <strong>Saved Gemini example</strong>
                  <p>{example.message}</p>
                  <p className="muted small-text">Review the extracted rows above. No new request was sent.</p>
                  <button type="button" className="link" onClick={() => setText('')}>Clear example</button>
                </>
              ) : (
                <button type="button" className="link" onClick={() => {
                  setText(toLines(example.guests))
                  showExample(true)
                }}>Try a saved Gemini example</button>
              )}
            </div>
          )}
          {!exampleOpen && (gemini || import.meta.env.VITE_BEDROCK_IMPORT === 'true') &&
            <PhotoReader gemini={gemini} text={text} onText={setText} known={existing.map((g) => g.name)} onFound={setFound} />}
        </div>
        {!text.trim() && !rsvp && (
          <div className="import-preview import-placeholder">
            <FileUp size={26} aria-hidden />
            <h3>Review your guest list</h3>
            <p>Paste rows or choose a CSV to check names, families and seating needs before adding anyone.</p>
            <p>Use yes or no in the template columns. Leave a cell blank if the guest has no such need.</p>
          </div>
        )}
        {text.trim() && (
          <section className="import-preview" aria-live="polite">
            <h3>{guests.length} new {guests.length === 1 ? 'guest' : 'guests'} found</h3>
            {errors.length > 0 && (
              <div className="import-errors" role="alert">
                {errors.map((error, i) => <p key={i}>{error}</p>)}
              </div>
            )}
            {!guests.length && !errors.length && <p>Add a guest row below the column headings.</p>}
            {guests.length > 0 && (
              <dl className="import-counts" aria-label="Import summary">
                <div><dt>Families</dt><dd>{counts.families}</dd></div>
                {NEEDS.map(({ key, label }) => (
                  <div key={key}><dt>{label}</dt><dd>{counts[key]}</dd></div>
                ))}
              </dl>
            )}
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
              <div className="duplicate-review">
                <p className="warn-text"><TriangleAlert size={16} aria-hidden />
                  <span>Check unrecognized needs before adding guests. Edit the list above or leave these out.</span>
                </p>
                <p>{unknown.join(', ')}</p>
                <label>
                  <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
                  Leave out the unrecognized needs
                </label>
              </div>
            )}
            {tooMany && <p className="form-error" role="alert">That would go over {MAX_GUESTS} guests, the most one event can have.</p>}
            <ul aria-label="Guests to import">
              {guests.slice(0, expanded ? guests.length : 5).map((g) => (
                <li key={g.id}>
                  <strong>{g.name}</strong>
                  <span>{[g.household, ...NEEDS.filter((n) => g[n.key]).map((n) => n.label)].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
            {guests.length > 5 && (
              <button type="button" className="link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? 'Show first 5 guests' : 'Review all ' + guests.length + ' guests'}
              </button>
            )}
            <FoundLinks links={found.filter((f) => !skipped.includes(f))} skipped={skipped} onRemove={(l) => setFound(found.filter((f) => f !== l))} />
          </section>
        )}
        <div className="import-actions">
          {rsvp && (
            <button type="button" className="primary wide" disabled={blocked} onClick={() => rsvp.compare(guests, links)}>
              Add &amp; Compare
            </button>
          )}
          <button type="button" className={rsvp ? 'secondary wide' : 'primary wide'} disabled={blocked} onClick={() => onImport(guests, links)}>
            {guests.length ? `Add ${guests.length} ${guests.length === 1 ? 'guest' : 'guests'}` : 'Add guests'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}
