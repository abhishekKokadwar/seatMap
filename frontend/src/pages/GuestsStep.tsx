import { useRemembered } from '../lib/navigation'
import { searchGuests } from '../lib/search'
import { Check, ClipboardPaste, Search, Trash2, UserPlus } from 'lucide-react'
import { memo, useCallback, useRef, useState, type FormEvent } from 'react'
import { ImportDialog } from '../components/ImportDialog'
import { NextLink } from '../components/NextLink'
import { MAX_GUESTS, newGuest, places, removeGuest, type Guest, type Need } from '../lib/event'
import { NEEDS } from '../lib/needs'
import { withLinks } from '../lib/links'
import type { StepProps } from '../lib/step'

export function GuestsStep({ event, update, updateWithUndo, nextHref }: StepProps) {
  const { guests } = event
  const [query, setQuery] = useRemembered('guestSearch', '')
  const [need, setNeed] = useRemembered<Need | null>('guestNeed', null)
  const [importing, setImporting] = useState(false)

  const shown = searchGuests(query, need ? guests.filter(g => g[need]) : guests)
  const room = places(event.tables)

  const edit = useCallback(
    (id: string, change: Partial<Guest>) =>
      update((e) => ({ ...e, guests: e.guests.map((g) => (g.id === id ? { ...g, ...change } : g)) })),
    [update],
  )
  const remove = useCallback((g: Guest) => updateWithUndo(`${g.name} removed`, (e) => removeGuest(e, g.id)), [updateWithUndo])

  return (
    <div className="split">
      <section className="card" aria-labelledby="guests-title">
        <div className="card-head">
          <h2 id="guests-title">Guest list</h2>
          <p className="muted">{guests.length} {guests.length === 1 ? 'guest' : 'guests'}</p>
          <button type="button" className="secondary small" onClick={() => setImporting(true)}>
            <ClipboardPaste size={16} aria-hidden /> Paste or upload a list
          </button>
        </div>

        <AddGuest
          full={guests.length >= MAX_GUESTS}
          onAdd={(g) => {
            setQuery('')
            setNeed(null)
            update((e) => ({ ...e, guests: [g, ...e.guests] }))
          }}
        />

        {guests.length > 0 ? (
          <>
            <div className="filters">
              <div className="guest-search">
                <label htmlFor="guest-search">Search guests</label>
                <div className="search">
                  <Search size={18} aria-hidden />
                  <input type="search" id="guest-search" placeholder="Search by name or family" value={query} onChange={(e) => setQuery(e.target.value)} />
                </div>
              </div>
              <div className="pills" role="group" aria-label="Show only guests with this need">
                {NEEDS.map(({ key, label, icon: Icon }) => (
                  <button key={key} type="button" className="pill" aria-pressed={need === key} onClick={() => setNeed(need === key ? null : key)}>
                    {need === key ? <Check size={15} aria-hidden /> : <Icon size={15} aria-hidden />} {label} <b>{guests.filter((g) => g[key]).length}</b>
                  </button>
                ))}
              </div>
            </div>

            <div className="guest-row guest-head" aria-hidden>
              <span>Name</span>
              <span>Family</span>
              {NEEDS.map((n) => <span key={n.key} className="col-need">{n.label}</span>)}
              <span />
            </div>
            <p className="guest-count muted small-text" role="status">{shown.length} of {guests.length} guests shown</p>
            <ul className="guest-list" aria-label="Guests">
              {shown.map((g) => <GuestRow key={g.id} guest={g} onEdit={edit} onRemove={remove} />)}
            </ul>
            {!shown.length && <p className="nothing">No guest matches. Try another name or clear the filter. <button type="button" className="link" onClick={() => { setQuery(''); setNeed(null) }}>Show all guests</button></p>}
          </>
        ) : (
          <div className="empty">
            <h3>Add your first guest</h3>
            <p className="muted">Type a name above, or paste the whole list from WhatsApp or Excel.</p>
          </div>
        )}
      </section>

      <aside className="panel">
        <section className={`card capacity${guests.length > room ? ' over' : ''}`} aria-labelledby="fit-title">
          <h2 id="fit-title">Will everyone fit?</h2>
          <p><strong>{guests.length}</strong> guests for <strong>{room}</strong> places</p>
          <div className="bar"><span style={{ transform: `scaleX(${Math.min(1, guests.length / room)})` }} /></div>
          <p className="muted">
            {guests.length > room
              ? `Add ${guests.length - room} more places in the hall before generating.`
              : `${room - guests.length} places free.`}
          </p>
        </section>
        <section className="card" aria-labelledby="needs-title">
          <h2 id="needs-title">What the needs mean</h2>
          <ul className="need-key">
            {NEEDS.map(({ key, label, icon: Icon, promise }) => (
              <li key={key}>
                <Icon size={18} aria-hidden />
                <span><strong>{label}</strong> guests {promise}.</span>
              </li>
            ))}
          </ul>
        </section>
        <NextLink href={nextHref}>Next: seating rules</NextLink>
      </aside>

      {importing && (
        <ImportDialog
          existing={guests}
          onClose={() => setImporting(false)}
          onImport={(added, links) => {
            updateWithUndo(`${added.length} guests added`, (e) => withLinks({ ...e, guests: [...added, ...e.guests] }, links))
            setImporting(false)
          }}
        />
      )}
    </div>
  )
}

function AddGuest({ full, onAdd }: { full: boolean; onAdd: (guest: Guest) => void }) {
  const [missing, setMissing] = useState(false)
  const name = useRef<HTMLInputElement>(null)
  const family = useRef<HTMLInputElement>(null)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const text = name.current!.value.trim()
    if (!text) {
      setMissing(true)
      return name.current!.focus()
    }
    onAdd(newGuest(text, family.current!.value.trim()))
    name.current!.value = '' // keep the family: the next person is usually from it too
    name.current!.focus()
  }
  return (
    <form className="add-guest" onSubmit={submit}>
      <div className="field">
        <label htmlFor="new-name">Guest name</label>
        <input ref={name} id="new-name" className="input" maxLength={80} autoComplete="off" placeholder="e.g. Kamla Mehta" title="Up to 80 characters"
          aria-invalid={missing} aria-describedby={missing ? 'name-hint' : undefined}
          onBlur={e => setMissing(!e.target.value.trim())}
          onChange={e => { if (e.target.value.trim()) setMissing(false) }} />
      </div>
      <div className="field">
        <label htmlFor="new-family">Family <span className="optional">optional</span></label>
        <input ref={family} id="new-family" className="input" maxLength={80} autoComplete="off" placeholder="e.g. Mehta" />
      </div>
      <button className="secondary" disabled={full}><UserPlus size={18} aria-hidden /> Add guest</button>
      {missing && <small id="name-hint" className="form-error" role="alert">Enter the guest's name before adding them.</small>}
      {full && <p className="form-error">SeatMap handles up to {MAX_GUESTS} guests per event.</p>}
    </form>
  )
}

type RowProps = { guest: Guest; onEdit: (id: string, change: Partial<Guest>) => void; onRemove: (guest: Guest) => void }

const GuestRow = memo(function GuestRow({ guest, onEdit, onRemove }: RowProps) {
  const { id, name, household } = guest
  return (
    <li className="guest-row">
      <label className="row-field name">
        <span className="mobile-caption" aria-hidden>Name</span>
      <input
        className="inline-input name"
        aria-label={`Name of ${name}`}
        defaultValue={name}
        key={`n-${name}`}
        maxLength={80}
        onBlur={(e) => {
          const text = e.target.value.trim()
          if (!text) e.target.value = name
          else if (text !== name) onEdit(id, { name: text })
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      </label>
      <label className="row-field family">
        <span className="mobile-caption">Family (optional)</span>
      <input
        className="inline-input family"
        aria-label={`Family of ${name}`}
        defaultValue={household}
        key={`f-${household}`}
        maxLength={80}
        placeholder="No family"
        onBlur={(e) => e.target.value.trim() !== household && onEdit(id, { household: e.target.value.trim() })}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      </label>
      {NEEDS.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          type="button"
          className="need"
          aria-pressed={guest[key]}
          aria-label={`${label}: ${name}`}
          title={label}
          onClick={() => onEdit(id, { [key]: !guest[key] })}
        >
          <Icon size={17} aria-hidden />
          <span className="mobile-caption">{label}</span>
          {guest[key] && <Check className="need-check" size={14} strokeWidth={3} aria-hidden />}
        </button>
      ))}
      <button type="button" className="icon-button" title={`Remove ${name}`} aria-label={`Remove ${name}`} onClick={() => onRemove(guest)}>
        <Trash2 size={17} aria-hidden />
        <span className="mobile-caption">Remove</span>
      </button>
    </li>
  )
})
