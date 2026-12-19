/** Hall geometry: where the stage, dance floor, entrance and tables go on the plan. */

export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Dance = 'centre' | 'stage' | 'none'
export type HallSetup = { stage: Side; entrance: Side; dance: Dance; positions?: Record<string, Point> }

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export const W = 1000
export const H = 720
const WALL = 20
const STAGE = { length: 320, depth: 56, gap: 16 }
const DOOR = { length: 140, depth: 12 }

const isVertical = (side: Side) => side === 'left' || side === 'right'

/** A rectangle of `length` along a wall, `depth` deep, centred at fraction `at` of that wall. */
function along(side: Side, length: number, depth: number, inset: number, at = 0.5): Rect {
  if (isVertical(side))
    return { x: side === 'left' ? inset : W - inset - depth, y: H * at - length / 2, w: depth, h: length }
  return { x: W * at - length / 2, y: side === 'top' ? inset : H - inset - depth, w: length, h: depth }
}

const distance = (c: Point, { x, y, w, h }: Rect) =>
  Math.hypot(c.x - Math.min(Math.max(c.x, x), x + w), c.y - Math.min(Math.max(c.y, y), y + h))

export type Layout = {
  stage: Rect
  door: Rect
  dance: Rect | null
  /** Radius available to each table, chairs included. */
  radius: number
  points: Point[]
}

/** Place `count` tables on the widest even grid that fits, filling from the stage outwards. */
export function layoutHall({ stage, entrance, dance }: HallSetup, count: number): Layout {
  const inset = { top: 46, right: 46, bottom: 46, left: 46 }
  inset[stage] += STAGE.depth + STAGE.gap
  if (entrance !== stage) inset[entrance] += 14
  const x0 = inset.left
  const y0 = inset.top
  const w = W - inset.left - inset.right
  const h = H - inset.top - inset.bottom

  let floor: Rect | null = null
  if (dance !== 'none') {
    const across = isVertical(stage) ? { w: w * 0.24, h: h * 0.46 } : { w: w * 0.42, h: h * 0.28 }
    floor = { x: x0 + (w - across.w) / 2, y: y0 + (h - across.h) / 2, ...across }
    if (dance === 'stage') {
      if (stage === 'top') floor.y = y0
      if (stage === 'bottom') floor.y = y0 + h - across.h
      if (stage === 'left') floor.x = x0
      if (stage === 'right') floor.x = x0 + w - across.w
    }
  }

  let points: Point[] = []
  let radius = 0
  let gap = 0 // between neighbours along a row
  for (let size = 240; size >= 30; size -= 2) {
    const cols = Math.floor(w / size)
    const rows = Math.floor(h / size)
    if (!cols || !rows) continue
    const [dx, dy] = [w / cols, h / rows]
    radius = Math.min(50, size * 0.46)
    gap = isVertical(stage) ? dy : dx
    points = []
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const p = { x: x0 + (c + 0.5) * dx, y: y0 + (r + 0.5) * dy }
        if (!floor || distance(p, floor) >= radius) points.push(p)
      }
    if (points.length >= count) break
  }
  const depth = (p: Point) => ({ top: p.y, bottom: -p.y, left: p.x, right: -p.x })[stage]
  const across = (p: Point) => (isVertical(stage) ? p.y : p.x)
  points.sort((a, b) => depth(a) - depth(b) || across(a) - across(b))

  // Centre a last row that is not full, unless the dance floor breaks it up.
  const used = points.slice(0, count)
  const row = points.filter((p) => depth(p) === depth(used.at(-1)!))
  const rowUsed = row.filter((p) => used.includes(p))
  const unbroken = Math.abs(across(row.at(-1)!) - across(row[0]) - (row.length - 1) * gap) < 1
  if (rowUsed.length < row.length && unbroken)
    for (const p of rowUsed) p[isVertical(stage) ? 'y' : 'x'] += ((row.length - rowUsed.length) * gap) / 2

  return {
    stage: along(stage, STAGE.length, STAGE.depth, WALL + 14),
    door: along(entrance, DOOR.length, DOOR.depth, WALL - DOOR.depth / 2, entrance === stage ? 0.86 : 0.5),
    dance: floor,
    radius,
    points: used,
  }
}

/** Check the full chair ring in the shared, unstretched hall. */
export function blockedBy(plan: Layout, index: number, point: Point): string | null {
  const { radius, points, stage, door, dance } = plan
  const { x, y } = point
  if (!Number.isFinite(x) || !Number.isFinite(y) ||
      Math.min(x, W - x, y, H - y) < WALL + radius) return 'Keep the chairs inside the hall'
  if (distance(point, stage) < radius) return 'Keep the stage clear'
  if (distance(point, door) < radius + 8) return 'Keep the entrance clear'
  if (dance && distance(point, dance) < radius) return 'Keep the dance floor clear'
  if (points.some((p, i) => i !== index && Math.hypot(p.x - x, p.y - y) < 2 * radius))
    return 'Too close to another table'
  return null
}

export function positionedHall(setup: HallSetup, tables: { id: string }[]): Layout {
  const plan = layoutHall(setup, tables.length)
  const positions = setup.positions
  if (!positions) return plan
  const custom = { ...plan, points: tables.map(({ id }, i) => positions[id] ?? plan.points[i]) }
  // Validate the final set together. A table may occupy a spot another table vacated.
  return custom.points.some((p, i) => positions[tables[i].id] && blockedBy(custom, i, p)) ? plan : custom
}

/** The same hall drawn wider. Tables spread out but keep their rows, so every screen shows one arrangement. */
export function stretch(plan: Layout, width: number): Layout {
  const k = width / W
  const wide = (r: Rect) => ({ ...r, x: r.x * k, w: r.w * k })
  return {
    ...plan,
    stage: wide(plan.stage),
    door: wide(plan.door),
    dance: plan.dance && wide(plan.dance),
    points: plan.points.map((p) => ({ x: p.x * k, y: p.y })),
  }
}

/** Indexes of the tables nearest a wall: the row or column along it. */
export function nearest(side: Side, { points, radius }: Layout): number[] {
  const depth = (p: Point) => ({ top: p.y, bottom: H - p.y, left: p.x, right: W - p.x })[side]
  const closest = Math.min(...points.map(depth))
  return points.flatMap((p, i) => (depth(p) < closest + radius ? [i] : []))
}

/** Indexes of the tables by the door, which is only part of its wall. */
export function nearDoor({ points, radius, door }: Layout): number[] {
  const away = points.map((p) => distance(p, door))
  const closest = Math.min(...away)
  return away.flatMap((d, i) => (d < closest + radius ? [i] : []))
}
