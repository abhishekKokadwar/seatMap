import { Flame, Footprints, MousePointerClick, Trash2, WindArrowDown } from 'lucide-react'
import { useState } from 'react'
import { Hall, HallLegend } from '../components/Hall'
import { NextLink } from '../components/NextLink'
import { NumberStepper, Segmented, Switch } from '../components/ui'
import { MAX_PLACES, MAX_TABLES, places, resizeTables, type Table } from '../lib/event'
import { layoutHall, nearest, type Dance, type HallSetup, type Side } from '../lib/layout'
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
const TRAITS = [
  { key: 'warm', label: 'Warm', hint: 'Near a heater or away from doors', icon: <Flame size={18} aria-hidden /> },
  { key: 'draughty', label: 'Draughty', hint: 'Cold air reaches it', icon: <WindArrowDown size={18} aria-hidden /> },
  { key: 'accessible', label: 'Step-free', hint: 'No steps on the way', icon: <Footprints size={18} aria-hidden /> },
] as const

/** The value all tables share, or null when they differ. */
const shared = <T,>(values: T[]): T | null => (values.every((v) => v === values[0]) ? values[0] : null)

export function HallStep({ event, update, updateWithUndo, nextHref }: StepProps) {
  const { hall, tables } = event
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const chosen = tables.filter((t) => picked.has(t.id)) // ignores tables removed since
  const selected = new Set(chosen.map((t) => t.id))

  const setHall = (change: Partial<HallSetup>) => update((e) => ({ ...e, hall: { ...e.hall, ...change } }))
  const toggle = (id: string) =>
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const sweep = (id: string) => setPicked((now) => (now.has(id) ? now : new Set(now).add(id)))
  const pickNear = (side: Side) =>
    setPicked(new Set(nearest(side, layoutHall(hall, tables.length)).map((i) => tables[i].id)))
  const edit = (change: Partial<Table>) =>
    update((e) => ({ ...e, tables: e.tables.map((t) => (selected.has(t.id) ? { ...t, ...change } : t)) }))

  const resize = (count: number) => {
    const change = (e: typeof event) => ({ ...e, tables: resizeTables(e.tables, count) })
    const removed = tables.length - count
    if (removed > 0) updateWithUndo(removed === 1 ? `${tables.at(-1)!.id} removed` : `${removed} tables removed`, change)
    else update(change)
  }

  return (
    <div className="split">
      <section className="card hall-card" aria-labelledby="hall-title">
        <div className="card-head">
          <h2 id="hall-title">Your hall</h2>
          <p className="muted">{tables.length} tables · {places(tables)} places</p>
        </div>
        <Hall setup={hall} tables={tables} guests={[]} assignment={{}} selected={selected} onToggle={toggle} onSweep={sweep} />
        <HallLegend />
      </section>

      <aside className="panel">
        <section className="card" aria-labelledby="room-title">
          <h2 id="room-title">Room</h2>
          <NumberStepper label="Tables" value={tables.length} min={1} max={MAX_TABLES} onChange={resize} />
          <Segmented legend="Stage" options={SIDES} value={hall.stage} onChange={(stage) => setHall({ stage })} />
          <Segmented legend="Entrance" options={SIDES} value={hall.entrance} onChange={(entrance) => setHall({ entrance })} />
          <Segmented legend="Dance floor" options={DANCE} value={hall.dance} onChange={(dance) => setHall({ dance })} />
        </section>

        <section className="card" aria-labelledby="tables-title">
          <div className="card-head">
            <h2 id="tables-title">
              {chosen.length === 0 ? 'Tables' : chosen.length === 1 ? `Table ${chosen[0].id}` : `${chosen.length} tables selected`}
            </h2>
            {chosen.length > 0 && (
              <button type="button" className="ghost small" onClick={() => setPicked(new Set())}>Clear</button>
            )}
          </div>

          <div className="pills" role="group" aria-label="Select a group of tables">
            <button type="button" className="pill" onClick={() => setPicked(new Set(tables.map((t) => t.id)))}>All tables</button>
            <button type="button" className="pill" onClick={() => pickNear(hall.stage)}>Nearest the stage</button>
            <button type="button" className="pill" onClick={() => pickNear(hall.entrance)}>Nearest the entrance</button>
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
        <NextLink href={nextHref}>Next: add guests</NextLink>
      </aside>
    </div>
  )
}
