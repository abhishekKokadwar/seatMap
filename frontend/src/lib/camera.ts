import { H, type Point } from './layout'

export const fullHall = { scale: 1, x: 0, y: 0 }
export const MAX_SCALE = 5
type View = typeof fullHall

export function frameTables(points: Point[], width: number) {
  if (!points.length) return fullHall
  const pad = 150
  const xs = points.map((p) => p.x)
  const ys = points.flatMap((p) => [p.y, p.y + 70]) // keep the badges under each table in view
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const s = Math.min(width / (x1 - x0 + 2 * pad), H / (y1 - y0 + 2 * pad), 2.4)
  if (s <= 1) return fullHall
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
  return constrain(width, s, width / 2 - cx * s, H / 2 - cy * s)
}

function constrain(width: number, scale: number, x: number, y: number) {
  const limit = (shift: number, size: number) => Math.min(0, Math.max(size * (1 - scale), shift))
  return { scale, x: limit(x, width), y: limit(y, H) }
}

export function pan(view: View, width: number, dx: number, dy: number) {
  return constrain(width, view.scale, view.x + dx, view.y + dy)
}

export function zoom(view: View, width: number, factor: number) {
  const scale = Math.max(1, Math.min(MAX_SCALE, view.scale * factor))
  const center = (size: number, offset: number) => size / 2 - (size / 2 - offset) * scale / view.scale
  return constrain(width, scale, center(width, view.x), center(H, view.y))
}
