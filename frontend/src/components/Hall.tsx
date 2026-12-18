import { Accessibility } from 'lucide-react'
import { useMemo, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { Assignment, Guest, Table } from '../lib/event'
import { H, layoutHall, stretch, W, type HallSetup, type Point, type Rect } from '../lib/layout'
import { capacity, type Move } from '../lib/plan'
import './hall.css'

// Each table is drawn in a fixed 100-unit box and scaled to the radius the layout gives it.
const BOX = 50
const TOP = 30
const CHAIR_RING = 41

function zoomTransform(points: Point[], width: number): string {
  if (!points.length) return 'translate(0px, 0px) scale(1)'
  const pad = 150
  const xs = points.map((p) => p.x)
  const ys = points.flatMap((p) => [p.y, p.y + 70]) // keep the badges under each table in view
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const s = Math.min(width / (x1 - x0 + 2 * pad), H / (y1 - y0 + 2 * pad), 2.4)
  if (s <= 1) return 'translate(0px, 0px) scale(1)'
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  const inside = (shift: number, size: number) => Math.min(0, Math.max(size - size * s, shift)) // no empty space at the edges
  return `translate(${inside(width / 2 - cx * s, width)}px, ${inside(H / 2 - cy * s, H)}px) scale(${s})`
}

function arrowPath(a: Point, b: Point, r: number): string {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const len = Math.hypot(dx, dy)
  const [ux, uy] = [dx / len, dy / len]
  const start = { x: a.x + ux * r, y: a.y + uy * r }
  const end = { x: b.x - ux * (r + 6), y: b.y - uy * (r + 6) }
  const bend = { x: (a.x + b.x) / 2 + uy * 24, y: (a.y + b.y) / 2 - ux * 24 }
  return `M ${start.x} ${start.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`
}

function Landmark({ at: { x, y, w, h }, label, className }: { at: Rect; label: string; className: string }) {
  const [cx, cy] = [x + w / 2, y + h / 2]
  return (
    <g className={className}>
      <rect x={x} y={y} width={w} height={h} rx="12" />
      <text x={cx} y={cy} dy="0.35em" transform={h > w * 1.5 ? `rotate(-90 ${cx} ${cy})` : undefined}>
        {label}
      </text>
    </g>
  )
}

/** Guests at each table, split because wheelchair guests use their own spaces. */
function countSeated(guests: Guest[], assignment: Assignment) {
  const counts: Record<string, { seats: number; spaces: number }> = {}
  for (const g of guests) {
    const table = assignment[g.id]
    if (table) (counts[table] ??= { seats: 0, spaces: 0 })[g.wheelchair ? 'spaces' : 'seats']++
  }
  return counts
}

type Props = {
  setup: HallSetup
  tables: Table[]
  /** Width of the plan, from `useHallWidth`. */
  width?: number
  guests: Guest[]
  assignment: Assignment
  /** Fill tables one after another, for a new seating. */
  stagger?: boolean
  /** Table id -> number of new guests seated there. */
  arrivals?: Record<string, number>
  moves?: (Move & { name: string })[]
  /** Tables to zoom into, or null for the whole hall. */
  focus?: string[] | null
  zoomDelayMs?: number
  selected?: Set<string>
  locatedTable?: string
  inspectedTables?: string[]
  /** Makes tables clickable. */
  onToggle?: (id: string) => void
  /** Also select tables that the mouse is dragged across. */
  onSweep?: (id: string) => void
  busy?: boolean
}

const NONE: never[] = []

export function Hall({
  setup,
  tables,
  width = W,
  guests,
  assignment,
  stagger = false,
  arrivals = {},
  moves = NONE,
  focus = null,
  zoomDelayMs = 0,
  selected,
  locatedTable,
  inspectedTables = NONE,
  onToggle,
  onSweep,
  busy = false,
}: Props) {
  const plan = useMemo(() => stretch(layoutHall(setup, tables.length), width), [setup, tables.length, width])
  const counts = useMemo(() => countSeated(guests, assignment), [guests, assignment])
  const at = Object.fromEntries(tables.map((t, i) => [t.id, plan.points[i]]))
  const scale = plan.radius / BOX
  const changed = new Set([...Object.keys(arrivals), ...moves.flatMap((m) => [m.from, m.to])])
  const seated = Object.values(counts).reduce((n, c) => n + c.seats + c.spaces, 0)
  const camera: CSSProperties = {
    transform: zoomTransform(focus ? focus.map((id) => at[id]) : [], width),
    transitionDelay: `${zoomDelayMs}ms`,
  }

  const controls = (id: string) => {
    if (!onToggle) return {}
    const sweep = (e: PointerEvent) => {
      if (onSweep && e.pointerType === 'mouse' && e.buttons === 1) onSweep(id)
    }
    return {
      role: 'button',
      tabIndex: 0,
      'aria-pressed': selected?.has(id) ?? false,
      onClick: () => onToggle(id),
      onKeyDown: (e: KeyboardEvent) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        onToggle(id)
      },
      onPointerEnter: sweep,
      onPointerLeave: sweep,
    }
  }

  return (
    <div className="hall-scroll">
      <svg
        className={`hall${busy ? ' busy' : ''}${stagger ? ' stagger' : ''}`}
        viewBox={`0 0 ${width} ${H}`}
        role={onToggle ? 'group' : 'img'}
        aria-label={`Hall plan: ${tables.length} tables, ${seated} guests seated`}
      >
        <defs>
          <marker id="arrowhead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" className="arrowhead" />
          </marker>
        </defs>
        <g className="camera" style={camera}>
          <rect className="floor" x={(20 * width) / W} y="20" width={((W - 40) * width) / W} height={H - 40} rx="22" />
          <rect className="door" {...{ x: plan.door.x, y: plan.door.y, width: plan.door.w, height: plan.door.h }} rx="6" />
          <EntranceLabel side={setup.entrance} door={plan.door} />
          <Landmark at={plan.stage} label="Stage" className="landmark stage" />
          {plan.dance && <Landmark at={plan.dance} label="Dance floor" className="landmark dance" />}

          {tables.map((t, i) => {
            const { x, y } = at[t.id]
            const n = counts[t.id] ?? { seats: 0, spaces: 0 }
            const cap = capacity(t)
            const located = t.id === locatedTable
            const inspected = inspectedTables.includes(t.id)
            const state = [inspected && 'inspected', located && 'located', changed.has(t.id) && 'changed', t.warm && 'warm', selected?.has(t.id) && 'selected']
            const traits = [t.warm && 'warm', t.draughty && 'draughty', t.wheelchair_spaces > 0 && 'has wheelchair space']
            return (
              <g
                key={t.id}
                className={['table', ...state].filter(Boolean).join(' ')}
                transform={`translate(${x} ${y})`}
                style={{ '--i': i } as CSSProperties}
                data-table={t.id}
                aria-label={[seated ? `${t.id}: ${n.seats + n.spaces} of ${cap} places used` : `${t.id}: ${cap} places`, ...traits, inspected && 'in selected change', located && 'searched guest sits here'].filter(Boolean).join(', ')}
                {...controls(t.id)}
              >
                <g className="table-body" transform={`scale(${scale})`}>
                  <circle r={BOX} className="halo" />
                  {t.draughty && <circle r={BOX - 2} className="draught-ring" />}
                  <circle r={TOP} className="table-top" />
                  {Array.from({ length: cap }, (_, k) => {
                    const space = k < t.wheelchair_spaces
                    const taken = space ? k < n.spaces : k - t.wheelchair_spaces < n.seats
                    const r = Math.min(5.6, (Math.PI * CHAIR_RING) / cap - 1)
                    return (
                      <rect
                        key={k}
                        className={`chair${space ? ' space' : ''}${taken ? ' taken' : ''}`}
                        x={-r}
                        y={-CHAIR_RING - r}
                        width={2 * r}
                        height={2 * r}
                        rx={space ? 2 : r}
                        transform={`rotate(${(k * 360) / cap})`}
                      />
                    )
                  })}
                  <text className="table-id" y="1">{t.id}</text>
                  <text className="table-count" y="15">{seated ? `${n.seats + n.spaces}/${cap}` : cap}</text>
                  {t.wheelchair_spaces > 0 && (
                    <Accessibility x={-7} y={-27} width={14} height={14} className="wheelchair" aria-hidden />
                  )}
                </g>
              </g>
            )
          })}

          {moves.map((m) => (
            <path
              key={m.id}
              d={arrowPath(at[m.from], at[m.to], plan.radius)}
              pathLength={1}
              className="move-path"
              markerEnd="url(#arrowhead)"
            />
          ))}

          {[...changed].map((id) => (
            <g key={id} transform={`translate(${at[id].x} ${at[id].y + plan.radius})`}>
              {arrivals[id] ? <text className="badge" y={16}>{`+${arrivals[id]} new`}</text> : null}
              {moves
                .filter((m) => m.to === id)
                .map((m, k) => (
                  <text key={m.id} className="badge moved-in" y={33 + k * 16}>{`${m.name} moved here`}</text>
                ))}
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}

function EntranceLabel({ side, door }: { side: HallSetup['entrance']; door: Rect }) {
  const cx = door.x + door.w / 2 + { left: 20, right: -20, top: 0, bottom: 0 }[side]
  const cy = door.y + door.h / 2 + { top: 20, bottom: -19, left: 0, right: 0 }[side]
  const turn = side === 'left' || side === 'right' ? `rotate(-90 ${cx} ${cy})` : undefined
  return (
    <text className="entrance-label" x={cx} y={cy} dy="0.35em" transform={turn}>
      Entrance
    </text>
  )
}

export function HallLegend({ also }: { also?: 'taken' | 'changed' }) {
  return (
    <ul className="legend" aria-label="Legend">
      <li><span className="swatch warm" /> Warm table</li>
      <li><span className="swatch cold" /> Draughty table</li>
      <li><span className="swatch space" /> Wheelchair space</li>
      {also === 'changed' && <li><span className="swatch changed" /> Changed in preview</li>}
      {also === 'taken' && <li><span className="swatch taken" /> Seat taken</li>}
    </ul>
  )
}
