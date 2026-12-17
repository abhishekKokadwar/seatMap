import { Accessibility } from 'lucide-react'
import type { CSSProperties } from 'react'
import { capacity, type Move } from './plan'
import type { Table } from './scenario'

const W = 1000
const H = 720
const COLS = 8
const ROWS = 6
const X0 = 115
const DX = 110
const Y0 = 175
const DY = 88
const R = 30
const DANCE = { c0: 2, c1: 5, r0: 2, r1: 3 } // grid cells left open for the dance floor

type Point = { x: number; y: number }

/** Table centres, numbered row by row from the stage, skipping the dance floor. */
function layout(tables: Table[]): Record<string, Point> {
  const cells: Point[] = []
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (!(r >= DANCE.r0 && r <= DANCE.r1 && c >= DANCE.c0 && c <= DANCE.c1))
        cells.push({ x: X0 + c * DX, y: Y0 + r * DY })
  return Object.fromEntries(tables.map((t, i) => [t.id, cells[i]]))
}

function zoomTransform(points: Point[]): string {
  if (!points.length) return 'translate(0px, 0px) scale(1)'
  const pad = 150
  const xs = points.map((p) => p.x)
  const ys = points.flatMap((p) => [p.y, p.y + 70]) // keep the badges under each table in view
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const s = Math.min(W / (x1 - x0 + 2 * pad), H / (y1 - y0 + 2 * pad), 2.4)
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  return `translate(${W / 2 - cx * s}px, ${H / 2 - cy * s}px) scale(${s})`
}

function arrowPath(a: Point, b: Point): string {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const len = Math.hypot(dx, dy)
  const [ux, uy] = [dx / len, dy / len]
  const start = { x: a.x + ux * (R + 8), y: a.y + uy * (R + 8) }
  const end = { x: b.x - ux * (R + 14), y: b.y - uy * (R + 14) }
  const bend = { x: (a.x + b.x) / 2 + uy * 24, y: (a.y + b.y) / 2 - ux * 24 }
  return `M ${start.x} ${start.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`
}

type Props = {
  tables: Table[]
  occupied: Record<string, number>
  /** Fill tables one after another, for the first generate. */
  stagger: boolean
  /** Table id -> number of new guests seated there. */
  arrivals: Record<string, number>
  moves: (Move & { name: string })[]
  /** Tables to zoom into, or null for the whole hall. */
  focus: string[] | null
  zoomDelayMs: number
}

export function Hall({ tables, occupied, stagger, arrivals, moves, focus, zoomDelayMs }: Props) {
  const at = layout(tables)
  const changed = new Set([...Object.keys(arrivals), ...moves.flatMap((m) => [m.from, m.to])])
  const movedIn: Record<string, string[]> = {}
  for (const m of moves) (movedIn[m.to] ??= []).push(m.name)
  const seated = Object.values(occupied).reduce((n, c) => n + c, 0)
  const camera: CSSProperties = {
    transform: zoomTransform(focus ? focus.map((id) => at[id]) : []),
    transitionDelay: `${zoomDelayMs}ms`,
  }

  return (
    <svg
      className="hall"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Hall plan: ${tables.length} tables, ${seated} guests seated`}
    >
      <defs>
        <marker id="arrowhead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="arrowhead" />
        </marker>
      </defs>
      <g className="camera" style={camera}>
        <rect className="floor" x="20" y="20" width={W - 40} height={H - 40} rx="18" />
        <rect className="stage" x="330" y="38" width="340" height="52" rx="10" />
        <text className="landmark" x="500" y="70">Stage</text>
        <text className="zone-label warm" x="60" y="128">Warm zone · heaters along this wall</text>
        <rect className="dance" x="290" y={Y0 + 2 * DY - 40} width="420" height={DY + 80} rx="14" />
        <text className="landmark" x="500" y={Y0 + 2.5 * DY + 5}>Dance floor</text>
        <rect className="door" x="430" y={H - 26} width="140" height="10" rx="5" />
        <text className="zone-label cold" x="940" y={H - 40} textAnchor="end">
          Entrance · draughty near the door
        </text>

        {tables.map((t, i) => {
          const { x, y } = at[t.id]
          const n = occupied[t.id] ?? 0
          const cap = capacity(t)
          const fill: CSSProperties = {
            strokeDasharray: `${(n / cap) * 100} 100`,
            transitionDelay: stagger ? `${i * 40}ms` : '0ms',
          }
          return (
            <g key={t.id} className={`table${changed.has(t.id) ? ' changed' : ''}`} transform={`translate(${x} ${y})`} data-table={t.id}>
              <title>
                {`${t.id}: ${n} of ${cap} places used${t.warm ? ', warm' : ''}${t.draughty ? ', draughty' : ''}${t.wheelchair_spaces ? ', wheelchair space' : ''}`}
              </title>
              {t.draughty && <circle r={R + 7} className="draught-ring" />}
              {changed.has(t.id) && <circle r={R + 9} className="changed-ring" />}
              <circle r={R} className={`table-top${t.warm ? ' warm' : ''}`} />
              <circle r={R} className="track" pathLength={100} />
              <circle r={R} className="fill" pathLength={100} style={fill} transform="rotate(-90)" />
              <text className="table-id" y="-2">{t.id}</text>
              <text className="table-count" y="14">{`${n}/${cap}`}</text>
              {t.wheelchair_spaces > 0 && (
                <Accessibility x={R - 12} y={-R - 6} width={16} height={16} className="wheelchair" aria-hidden />
              )}
              {arrivals[t.id] ? (
                <text className="badge" y={R + 22}>{`+${arrivals[t.id]} new`}</text>
              ) : null}
              {movedIn[t.id]?.map((name, k) => (
                <text key={name} className="badge moved-in" y={R + 40 + k * 16}>{`${name} moved here`}</text>
              ))}
            </g>
          )
        })}

        {moves.map((m) => (
          <path
            key={m.id}
            d={arrowPath(at[m.from], at[m.to])}
            pathLength={1}
            className="move-path"
            markerEnd="url(#arrowhead)"
          />
        ))}
      </g>
    </svg>
  )
}
