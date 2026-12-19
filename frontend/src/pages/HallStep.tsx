import type { Overlay } from '../lib/overlays'
import { useRemembered } from '../lib/navigation'
import { Check, Flame, Footprints, Move, MousePointerClick, Trash2, WindArrowDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { Hall, HallLegend } from '../components/Hall'
import { NextLink } from '../components/NextLink'
import { NumberStepper, Segmented, Switch } from '../components/ui'
import { MAX_PLACES, MAX_TABLES, minimumTableCount, places, resizeTables, setPlaces, type Table } from '../lib/event'
import { useHallWidth } from '../lib/hallWidth'
import { positionedHall, nearDoor, nearest, type Dance, type HallSetup, type Point, type Side } from '../lib/layout'
import type { StepProps } from '../lib/step'

const SIDES: { value: Side; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'right', label: 'Right' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'left', label: 'Left' },
]
const DANCE: { value: Dance; label: string }[] = [
  { value: 'centre', label: 'Centre' },
  { value: 'stage', label: 'By the stage' },
  { value: 'none', label: 'None' },
]
const layouts = [
  { label: 'Central dance floor', setup: { stage: 'top', entrance: 'bottom', dance: 'centre' } },
  { label: 'Side stage', setup: { stage: 'left', entrance: 'right', dance: 'stage' } },
  { label: 'Dinner only', setup: { stage: 'top', entrance: 'bottom', dance: 'none' } },
] as const

const TRAITS = [
  { key: 'warm', label: 'Warm', hint: 'Near a heater or away from doors', icon: <Flame size={18} aria-hidden /> },
  { key: 'draughty', label: 'Draughty', hint: 'Cold air reaches it', icon: <WindArrowDown size={18} aria-hidden /> },
  { key: 'accessible', label: 'Step-free', hint: 'No steps on the way', icon: <Footprints size={18} aria-hidden /> },
] as const

/** The value all tables share, or null when they differ. */
const shared = <T,>(values: T[]): T | null => (values.every((v) => v === values[0]) ? values[0] : null)

export function HallStep({ event, update, updateWithUndo, nextHref }: StepProps) {
  const { hall, tables } = event
  const [picked, setPicked] = useRemembered('hallSelection', new Set<string>())
  const chosen = tables.filter((t) => picked.has(t.id)) // ignores tables removed since
  const selected = new Set(chosen.map((t) => t.id))

  const [editing, setEditing] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const hasSelection = chosen.length > 0
  const selectionLabel = chosen.length === 1 ? 'Table ' + chosen[0].id : chosen.length + ' tables selected'
  const toggleEditor = () => {
    setEditing(!editing)
    requestAnimationFrame(() => (editing ? editButton.current : heading.current)?.focus())
  }

  const [overlay, setOverlay] = useRemembered<Overlay>('hallOverlay', 'seating')
  const [moving, setMoving] = useState(false)
  const automatic = ({ stage, entrance, dance }: HallSetup) => ({ stage, entrance, dance })
  const setHall = (change: Partial<HallSetup>) => {
    const apply = (e: typeof event) => ({ ...e, hall: { ...automatic(e.hall), ...change } })
    if (hall.positions) updateWithUndo('Room changed and tables realigned', apply)
    else update(apply)
  }
  const moveTable = (index: number, point: Point) => {
    const id = tables[index].id
    updateWithUndo(`${id} moved`, e => ({
      ...e, hall: { ...e.hall, positions: { ...e.hall.positions, [id]: point } },
    }))
  }
  const toggle = (id: string) => {
    setEditing(false)
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const sweep = (id: string) => {
    setEditing(false)
    setPicked((now) => (now.has(id) ? now : new Set(now).add(id)))
  }
  const [hallBox, width] = useHallWidth()
  const plan = positionedHall(hall, tables)
  const groups = [
    { label: 'All tables', ids: tables.map((t) => t.id) },
    { label: 'Nearest the stage', ids: nearest(hall.stage, plan).map((i) => tables[i].id) },
    { label: 'Nearest the entrance', ids: nearDoor(plan).map((i) => tables[i].id) },
  ]
  const edit = (change: Partial<Table>) =>
    update((e) => ({ ...e, tables: e.tables.map((t) => (selected.has(t.id) ? { ...t, ...change } : t)) }))

  const minimum = minimumTableCount(event)
  const resize = (count: number) => {
    if (count < minimum) return
    const change = (e: typeof event) => ({ ...e, hall: automatic(e.hall), tables: resizeTables(e.tables, count) })
    const removed = tables.length - count
    if (hall.positions) updateWithUndo('Table count changed and tables realigned', change)
    else if (removed > 0) updateWithUndo(removed === 1 ? `${tables.at(-1)!.id} removed` : `${removed} tables removed`, change)
    else update(change)
  }

  const perTable = shared(tables.map((t) => t.seats + t.wheelchair_spaces))
  const setPerTable = (count: number) => {
    const change = (e: typeof event) => ({ ...e, tables: setPlaces(e.tables, count) })
    if (perTable === null) updateWithUndo(`Every table now has ${count} places`, change) // replaces sizes set one by one
    else update(change)
  }

  const roomControls = (
    <>
      <NumberStepper label="Tables" value={tables.length} min={minimum} max={MAX_TABLES} onChange={resize} />
      {minimum > 1 && <p className="muted small-text">
        {tables[minimum - 1].id} has a table lock. Remove it in Rules to reduce the hall below {minimum} tables.
      </p>}
      <NumberStepper
        label="Places per table"
        value={perTable}
        min={1 + Math.max(...tables.map((t) => t.wheelchair_spaces))}
        max={MAX_PLACES}
        onChange={setPerTable}
      />
      <p className="total"><span>Total places</span> <strong>{places(tables)}</strong></p>
      <Segmented legend="Stage" options={SIDES} value={hall.stage} onChange={(stage) => setHall({ stage })} />
      <Segmented legend="Entrance" options={SIDES} value={hall.entrance} onChange={(entrance) => setHall({ entrance })} />
      <Segmented legend="Dance floor" options={DANCE} value={hall.dance} onChange={(dance) => setHall({ dance })} />
    </>
  )

  return (
    <div className="split">
      <section className="card hall-card" aria-labelledby="hall-title">
        <div className="card-head">
          <h2 id="hall-title">Your hall</h2>
          <p className="muted">{tables.length} tables · {places(tables)} places</p>
          <button type="button" className="pill" aria-pressed={moving} onClick={() => setMoving(!moving)}>
            {moving ? <Check size={16} aria-hidden /> : <Move size={16} aria-hidden />}
            {moving ? 'Done moving' : 'Move tables'}
          </button>
        </div>
        <div className="pills layouts" role="group" aria-label="Hall layouts">
          {layouts.map(({ label, setup }) => {
            const active = hall.stage === setup.stage && hall.entrance === setup.entrance && hall.dance === setup.dance
            return (
              <button key={label} type="button" className="pill" aria-pressed={active}
                onClick={() => {
                  if (!active) updateWithUndo('Hall layout changed', e => ({ ...e, hall: { ...setup } }))
                }}>
                {active && <Check size={14} aria-hidden />}{label}
              </button>
            )
          })}
          {hall.positions && (
            <button type="button" className="ghost small"
              onClick={() => updateWithUndo('Table positions reset', e => ({ ...e, hall: automatic(e.hall) }))}>
              Reset positions
            </button>
          )}
        </div>
        <div ref={hallBox}>
          <Hall overlay={overlay} capacityOnly key={moving ? 'move' : 'select'} width={width} setup={hall} tables={tables} guests={[]} assignment={{}} selected={moving ? undefined : selected}
            onToggle={toggle} onSweep={sweep} onMoveTable={moving ? moveTable : undefined} />
        </div>
        {hasSelection && (
          <button ref={editButton} type="button" className="button secondary mobile-edit" aria-expanded={editing}
            aria-controls="table-settings" onClick={toggleEditor}>
            {selectionLabel} · {editing ? 'Close editor' : 'Edit tables'}
          </button>
        )}
        <HallLegend tables={tables} overlay={overlay} onChange={setOverlay} />
      </section>

      <aside className="panel">
        {!hasSelection && (
          <section className="card" aria-labelledby="room-title">
            <h2 id="room-title">Room</h2>
            {roomControls}
          </section>
        )}
        <section id="table-settings" className={hasSelection && !editing ? 'card mobile-edit-closed' : 'card'} aria-labelledby="tables-title">
          <div className="card-head">
            <h2 ref={heading} tabIndex={-1} id="tables-title">
              {hasSelection ? selectionLabel : 'Tables'}
            </h2>
            {chosen.length > 0 && (
              <button type="button" className="ghost small" onClick={() => { setEditing(false); setPicked(new Set()) }}>Clear</button>
            )}
          </div>

          <div className="pills" role="group" aria-label="Select a group of tables">
            {groups.map(({ label, ids }) => {
              const on = ids.length === selected.size && ids.every((id) => selected.has(id))
              return (
                <button key={label} type="button" className="pill" aria-pressed={on} onClick={() => setPicked(new Set(on ? [] : ids))}>
                  {on && <Check size={15} aria-hidden />}
                  {label} <b>{ids.length}</b>
                </button>
              )
            })}
          </div>

          {chosen.length === 0 ? (
            <p className="hint">
              <MousePointerClick size={20} aria-hidden />
              Click tables on the plan to set their seats, warmth and access. Drag across several to select them together.
            </p>
          ) : (
            <>
              <NumberStepper
                label="Seats at each"
                value={shared(chosen.map((t) => t.seats))}
                min={1}
                max={MAX_PLACES - Math.max(...chosen.map((t) => t.wheelchair_spaces))}
                onChange={(seats) => edit({ seats })}
              />
              <NumberStepper
                label="Wheelchair spaces at each"
                value={shared(chosen.map((t) => t.wheelchair_spaces))}
                min={0}
                max={Math.min(4, MAX_PLACES - Math.max(...chosen.map((t) => t.seats)))}
                onChange={(wheelchair_spaces) => edit({ wheelchair_spaces })}
              />
              {TRAITS.map(({ key, ...trait }) => {
                const on = shared(chosen.map((t) => t[key]))
                return <Switch key={key} {...trait} checked={on === true} mixed={on === null} onChange={(v) => edit({ [key]: v })} />
              })}
              {chosen.length < tables.length && (
                <button
                  type="button"
                  className="ghost small remove"
                  onClick={() =>
                    updateWithUndo(chosen.length === 1 ? `${chosen[0].id} removed` : `${chosen.length} tables removed`, (e) => ({
                      ...e,
                      tables: e.tables.filter((t) => !selected.has(t.id)),
                    }))
                  }
                >
                  <Trash2 size={16} aria-hidden /> Remove {chosen.length === 1 ? 'this table' : 'these tables'}
                </button>
              )}
            </>
          )}
        </section>
        {hasSelection && (
          <details className="card room-summary">
            <summary>Room settings · {tables.length} {tables.length === 1 ? 'table' : 'tables'}</summary>
            {roomControls}
          </details>
        )}
        <NextLink href={nextHref}>Next: add guests</NextLink>
      </aside>
    </div>
  )
}
