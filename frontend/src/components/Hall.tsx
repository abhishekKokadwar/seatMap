import { accessLabel, hallTotals, type Overlay } from '../lib/overlays'
import { Accessibility, Flame, Footprints, LayoutGrid, Minus, Plus, Thermometer, UserRound, Wind } from 'lucide-react'
import { useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { Assignment, Guest, Table } from '../lib/event'
import { H, positionedHall, stretch, W, type HallSetup, type Point, type Rect } from '../lib/layout'
import { capacity, countSeated, type Move } from '../lib/plan'
import { frameTables, fullHall, MAX_SCALE, pan, zoom } from '../lib/camera'
import { useTableDrag } from './useTableDrag'
import './hall.css'

// Each table is drawn in a fixed 100-unit box and scaled to the radius the layout gives it.
const BOX = 50
const TOP = 30
const CHAIR_RING = 41

function moveRoute(a: Point, b: Point, r: number) {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const len = Math.hypot(dx, dy)
  const [ux, uy] = [dx / len, dy / len]
  const start = { x: a.x + ux * r, y: a.y + uy * r }
  const end = { x: b.x - ux * (r + 6), y: b.y - uy * (r + 6) }
  const bend = { x: (a.x + b.x) / 2 + uy * 24, y: (a.y + b.y) / 2 - ux * 24 }
  const curve = `${start.x} ${start.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`
  return {
    arrow: `M ${curve}`,
    journey: `M ${a.x} ${a.y} L ${curve} L ${b.x} ${b.y}`,
  }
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

type Props = {
  overlay?: Overlay
  capacityOnly?: boolean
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
  reveal?: boolean
  selected?: Set<string>
  locatedTable?: string
  affectedTables?: string[]
  inspectedTables?: string[]
  matchingTables?: ReadonlySet<string>
  /** Makes tables clickable. */
  onToggle?: (id: string) => void
  onMoveTable?: (index: number, point: Point) => void
  onSweep?: (id: string) => void
  zoomable?: boolean
  busy?: boolean
}

const NONE: never[] = []

export function Hall({
  overlay = 'seating',
  capacityOnly = false,
  setup,
  tables,
  width = W,
  guests,
  assignment,
  stagger = false,
  arrivals = {},
  moves = NONE,
  focus = null,
  reveal = false,
  selected,
  locatedTable,
  inspectedTables = NONE,
  affectedTables = NONE,
  matchingTables,
  onToggle,
  onSweep,
  onMoveTable,
  zoomable = false,
  busy = false,
}: Props) {
  const markerId = useId()
  const base = useMemo(() => positionedHall(setup, tables), [setup, tables])
  const plan = useMemo(() => stretch(base, width), [base, width])
  const placement = useTableDrag(base, width, onMoveTable)
  const moving = onMoveTable && placement.candidate
  const destination = moving && { x: moving.point.x * width / W, y: moving.point.y }
  const counts = useMemo(() => countSeated(guests, assignment), [guests, assignment])
  const at = Object.fromEntries(tables.map((t, i) => [t.id, plan.points[i]]))
  const scale = plan.radius / BOX
  const changed = new Set([...affectedTables, ...Object.keys(arrivals), ...moves.flatMap((m) => [m.from, m.to])])
  const seated = Object.values(counts).reduce((n, c) => n + c.seats + c.spaces, 0)
  const [manual, setManual] = useState<typeof fullHall | null>(null)
  // Reset manual framing when navigation changes, keeping focused table nodes mounted.
  const target = JSON.stringify([zoomable, width, focus, locatedTable, inspectedTables])
  const [lastTarget, setLastTarget] = useState(target)
  if (target !== lastTarget) {
    setLastTarget(target)
    setManual(null)
  }
  const view = manual ?? frameTables(focus ? focus.map((id) => at[id]) : [], width)
  const camera: CSSProperties = {
    transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
    transitionProperty: manual ? 'none' : undefined,
  }
  const drag = useRef<{ id: number; x: number; y: number; start: typeof fullHall } | null>(null)
  const dragged = useRef(false)
  const pannable = zoomable && view.scale > 1
  function beginDrag(e: PointerEvent<SVGSVGElement>) {
    if (!e.isPrimary || e.button !== 0) return
    dragged.current = false
    if (pannable) drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: view }
  }
  function moveDrag(e: PointerEvent<SVGSVGElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!dragged.current && Math.hypot(dx, dy) < 5) return
    dragged.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    const units = width / e.currentTarget.getBoundingClientRect().width
    setManual(pan(d.start, width, dx * units, dy * units))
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
    <>
    {zoomable && (
      <div role="group" aria-label="Map zoom" className="map-zoom">
        <button type="button" className="secondary" aria-label="Zoom out" disabled={view.scale <= 1}
          onClick={() => setManual(zoom(view, width, 1 / 1.5))}><Minus size={18} /></button>
        <output aria-label="Magnification">{Math.round(view.scale * 100)}%</output>
        <button type="button" className="secondary" aria-label="Zoom in" disabled={view.scale >= MAX_SCALE}
          onClick={() => setManual(zoom(view, width, 1.5))}><Plus size={18} /></button>
        <button type="button" className="ghost" disabled={!pannable} onClick={() => setManual(fullHall)}>Fit hall</button>
      </div>
    )}
    {onMoveTable && (
      <p className="move-hint" role="status" data-blocked={!!placement.message}>
        {moving && <strong>{tables[moving.index].id} &middot; </strong>}
        {placement.message || (moving ? 'Release to place here' : 'Drag a table or use arrow keys. Press Esc to cancel a drag.')}
      </p>
    )}
    <div className={zoomable ? 'hall-scroll interactive' : 'hall-scroll'}>
      <svg
        className={`hall${onMoveTable ? ' positioning' : ''}${busy ? ' busy' : ''}${stagger ? ' stagger' : ''}${reveal && !manual ? ' reveal' : ''}`}
        data-overlay={overlay}
        viewBox={`0 0 ${width} ${H}`}
        style={pannable ? { touchAction: 'none', cursor: 'grab' } : undefined}
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={() => { drag.current = null }}
        onPointerCancel={() => { drag.current = null }}
        onClickCapture={(e) => { if (dragged.current && e.detail) e.stopPropagation() }}
        role={onToggle ? 'group' : 'img'}
        aria-label={`Hall plan: ${tables.length} tables, ${seated} guests seated`}
      >
        <defs>
          <marker id={markerId} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" className="arrowhead" />
          </marker>
        </defs>
        <g className="camera" style={camera}>
          <rect className="floor" x={(20 * width) / W} y="20" width={((W - 40) * width) / W} height={H - 40} rx="22" />
          <rect className="door" {...{ x: plan.door.x, y: plan.door.y, width: plan.door.w, height: plan.door.h }} rx="6" />
          <EntranceLabel side={setup.entrance} door={plan.door} />
          <Landmark at={plan.stage} label="Stage" className="landmark stage" />
          {plan.dance && <Landmark at={plan.dance} label="Dance floor" className="landmark dance" />}

          {moving && destination && (
            <g pointerEvents="none" aria-hidden="true">
              <line className="placement-guide" x1={plan.points[moving.index].x} y1={plan.points[moving.index].y}
                x2={destination.x} y2={destination.y} />
              <circle className="table-origin" cx={plan.points[moving.index].x} cy={plan.points[moving.index].y} r={plan.radius} />
            </g>
          )}

          {tables.map((t, i) => {
            const held = moving?.index === i
            const { x, y } = held && destination && !moving.problem ? destination : at[t.id]
            const n = counts[t.id] ?? { seats: 0, spaces: 0 }
            const cap = capacity(t)
            const located = t.id === locatedTable
            const inspected = inspectedTables.includes(t.id)
            const dimmed = matchingTables !== undefined && !matchingTables.has(t.id)
            const state = [dimmed && 'dimmed', inspected && 'inspected', located && 'located', changed.has(t.id) && 'changed', t.warm && 'warm', selected?.has(t.id) && 'selected']
            const access = overlay === 'accessibility'
            const climate = overlay === 'temperature'
            const spaces = accessLabel(t, capacityOnly ? null : n.spaces)
            const route = t.accessible ? 'Step-free' : 'Steps'
            const label = climate
              ? t.warm && t.draughty ? 'Both' : t.warm ? 'Warm' : t.draughty ? 'Draught' : 'Neutral'
              : spaces
            const traits = [t.warm && 'warm', t.draughty && 'draughty', t.wheelchair_spaces > 0 && 'has wheelchair space',
              access && route, access && t.wheelchair_spaces > 0 && 'wheelchair: ' + spaces,
              climate && !t.warm && !t.draughty && 'neutral']
            return (
              <g
                key={t.id}
                className={['table', held && 'held', ...state].filter(Boolean).join(' ')}
                transform={`translate(${x} ${y})`}
                style={{ '--i': i } as CSSProperties}
                data-table={t.id}
                data-route={access ? route : undefined}
                data-wheelchair={access && t.wheelchair_spaces > 0
                  ? capacityOnly ? 'capacity' : n.spaces < t.wheelchair_spaces ? 'available' : 'occupied'
                  : undefined}
                data-layer-label={overlay === 'seating' ? undefined : label}
                aria-label={[seated ? `${t.id}: ${n.seats + n.spaces} of ${cap} places used` : `${t.id}: ${cap} places`, ...traits, dimmed && 'outside table filters', inspected && 'in selected change', located && 'searched guest sits here'].filter(Boolean).join(', ')}
                {...(onMoveTable ? placement.handlers(i) : controls(t.id))}
              >
                {overlay !== 'seating' && <title>{t.id} &middot; {access && t.wheelchair_spaces > 0
                  ? `${route}, wheelchair: ${spaces}` : climate && t.warm && t.draughty ? 'Warm and draughty' : label}</title>}
                <g className="table-body" transform={`scale(${scale})`}>
                  <circle r={BOX} className="halo" />
                  {selected?.has(t.id) && (
                    <g className="table-check" transform="translate(32 -32)" aria-hidden>
                      <circle r="12" fill="var(--primary)" />
                      <path d="M-6 0 L-2 4 L6 -5" fill="none" stroke="white" strokeWidth="3" />
                    </g>
                  )}
                  {!access && t.draughty && <circle r={BOX - 2} className="draught-ring" />}
                  {overlay === 'seating' ? (
                    <>
                      <circle r={TOP} className="table-top" />
                      <g className="seat-ring">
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
                      </g>
                      <text className="table-id" y="1">{t.id}</text>
                      <text className="table-count" y="15">{seated ? `${n.seats + n.spaces}/${cap}` : cap}</text>
                      {t.wheelchair_spaces > 0 && (
                        <Accessibility x={-7} y={-27} width={14} height={14} className="wheelchair" aria-hidden />
                      )}
                    </>
                  ) : (
                    <g className="overlay-marker" aria-hidden="true">
                      <circle r="41" />
                      {climate && t.warm && <Flame x={t.draughty ? -20 : -10} y={-34} size={20} />}
                      {climate && t.draughty && <Wind x={t.warm ? 0 : -10} y={-34} size={20} />}
                      {access && (t.wheelchair_spaces > 0
                        ? <Accessibility x={-10} y={-34} size={20} />
                        : <Footprints x={-10} y={-34} size={20} />)}
                      <text y="6" className="overlay-id">{t.id}</text>
                      <text y="24">{label}</text>
                    </g>
                  )}
                </g>
              </g>
            )
          })}

          {moving?.problem && destination && (
            <circle className="blocked-drop" pointerEvents="none" cx={destination.x} cy={destination.y} r={plan.radius} />
          )}

          {moves.map((m) => {
            const { arrow, journey } = moveRoute(at[m.from], at[m.to], plan.radius)
            const animate = moves.length === 1 && (reveal || inspectedTables.length === 2)
            return (
              <g key={m.id} aria-hidden="true" pointerEvents="none">
                <path d={arrow} pathLength={1} className="move-path" markerEnd={`url(#${markerId})`} />
                {animate && (
                  <g className="guest-traveler" key={reveal ? 'reveal' : 'inspect'}
                    style={{ offsetPath: `path("${journey}")` }}>
                    <circle r="15" />
                    <UserRound x={-10} y={-10} width={20} height={20} />
                  </g>
                )}
              </g>
            )
          })}

          {[...changed].filter((id) => at[id]).map((id) => (
            <g key={id} transform={`translate(${at[id].x} ${at[id].y + plan.radius})`}>
              {arrivals[id] ? <text className="badge" y={16}>{`+${arrivals[id]} new`}</text> : null}
            </g>
          ))}
        </g>
      </svg>
    </div>
    {moves.length > 0 && (
      <ul className="move-labels" aria-label="Guest moves">
        {moves.map((m) => (
          <li key={m.id}><span>{m.name}</span> <strong>{m.from} &rarr; {m.to}</strong></li>
        ))}
      </ul>
    )}
    </>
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

const layers = [
  ['seating', 'Seating', LayoutGrid],
  ['temperature', 'Temperature', Thermometer],
  ['accessibility', 'Accessibility', Accessibility],
] as const

type LegendProps = {
  tables: Table[]
  overlay: Overlay
  onChange: (value: Overlay) => void
  also?: 'taken' | 'changed'
}

export function HallLegend({ tables, overlay, onChange, also }: LegendProps) {
  const totals = hallTotals(tables)
  return (
    <div className="hall-layers">
      <div className="layer-switch" role="group" aria-label="Hall view">
        {layers.map(([value, label, Icon]) => (
          <button key={value} type="button" aria-pressed={overlay === value} onClick={() => onChange(value)}>
            <Icon size={15} aria-hidden />{label}
          </button>
        ))}
      </div>
      <ul className="legend" aria-label="Legend" aria-live="polite">
        {overlay === 'temperature' ? (
          <>
            <li><Flame size={16} color="var(--warm)" aria-hidden />{totals.warm} warm</li>
            <li><Wind size={16} color="var(--cold)" aria-hidden />{totals.draughty} draughty</li>
            <li>{totals.neutral} neutral</li>
          </>
        ) : overlay === 'accessibility' ? (
          <>
            <li><Footprints size={16} color="var(--success)" aria-hidden />{totals.stepFree} step-free</li>
            <li><Accessibility size={16} color="var(--cold)" aria-hidden />{totals.spaces} wheelchair {totals.spaces === 1 ? 'space' : 'spaces'}</li>
            {totals.stepFree < tables.length && <li><span className="swatch steps" />Steps</li>}
          </>
        ) : (
          <>
            <li><span className="swatch warm" /> Warm table</li>
            <li><span className="swatch cold" /> Draughty table</li>
            <li><span className="swatch space" /> Wheelchair space</li>
            {also === 'taken' && <li><span className="swatch taken" /> Seat taken</li>}
          </>
        )}
        {also === 'changed' && <li><span className="swatch changed" /> Changed in preview</li>}
      </ul>
    </div>
  )
}
