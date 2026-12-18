import { searchGuests } from '../lib/search'
import { useId, useState } from 'react'
import type { Guest } from '../lib/event'

type Props = {
  label: string
  guests: Guest[]
  value: string | null
  onChange: (id: string | null) => void
  placeholder?: string
}

const MOST = 6

const guestLabel = (g: Guest) => (g.household && !g.name.includes(g.household) ? `${g.name} (${g.household})` : g.name)

/** Type-ahead guest search, following the ARIA combobox pattern. */
export function GuestPicker({ label, guests, value, onChange, placeholder = 'Type a name' }: Props) {
  const id = useId()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const chosen = guests.find((g) => g.id === value)
  const q = query.trim().toLowerCase()
  const matches = q ? searchGuests(q, guests).slice(0, MOST) : []
  const showing = open && q !== ''

  const choose = (g: Guest) => {
    onChange(g.id)
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="picker">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        role="combobox"
        autoComplete="off"
        aria-expanded={showing}
        aria-controls={`${id}-list`}
        aria-activedescendant={showing && matches[active] ? `${id}-${active}` : undefined}
        placeholder={placeholder}
        value={chosen ? guestLabel(chosen) : query}
        onChange={(e) => {
          onChange(null) // typing again starts a new search
          setQuery(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const step = e.key === 'ArrowDown' ? 1 : -1
            if (matches.length) setActive((active + step + matches.length) % matches.length)
            setOpen(true)
          } else if (e.key === 'Enter' && showing && matches[active]) {
            e.preventDefault()
            choose(matches[active])
          } else if (e.key === 'Escape') setOpen(false)
        }}
      />
      {showing && (
        <ul id={`${id}-list`} role="listbox" aria-label={label}>
          {matches.map((g, i) => (
            <li
              key={g.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerDown={(e) => {
                e.preventDefault() // keep focus in the input
                choose(g)
              }}
            >
              {g.name} {g.household && <small>{g.household}</small>}
            </li>
          ))}
          {!matches.length && <li className="muted">No guest matches “{query}”. Try a shorter name or check the guest list.</li>}
        </ul>
      )}
    </div>
  )
}
