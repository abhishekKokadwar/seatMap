import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { blockedBy, W, type Layout, type Point } from '../lib/layout'

type Drag = { index: number; pointer: number; offset: Point }
type Candidate = { index: number; point: Point; problem: string | null }

function coordinates(e: PointerEvent<SVGGElement>, width: number): Point {
  // The camera matrix includes SVG letterboxing and CSS scaling.
  const matrix = (e.currentTarget.parentNode as SVGGElement).getScreenCTM()!
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse())
  return { x: p.x * W / width, y: p.y }
}

export function useTableDrag(plan: Layout, width: number, move?: (index: number, p: Point) => void) {
  const drag = useRef<Drag | null>(null)
  const [candidate, setCandidate] = useState<Candidate | null>(null)
  const [message, setMessage] = useState('')

  function cancel() {
    drag.current = null
    setCandidate(null)
  }

  function commit(index: number, point: Point) {
    const problem = blockedBy(plan, index, point)
    setMessage(problem ?? '')
    const start = plan.points[index]
    if (!problem && Math.hypot(point.x - start.x, point.y - start.y) >= 1) move?.(index, point)
  }

  function handlers(index: number) {
    function target(e: PointerEvent<SVGGElement>) {
      const d = drag.current
      if (!d || d.pointer !== e.pointerId || d.index !== index) return
      const p = coordinates(e, width)
      return { x: p.x - d.offset.x, y: p.y - d.offset.y }
    }
    return {
      role: 'button',
      tabIndex: 0,
      onPointerDown(e: PointerEvent<SVGGElement>) {
        if (!e.isPrimary || e.button !== 0) return
        const p = coordinates(e, width)
        const start = plan.points[index]
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.focus({ preventScroll: true })
        drag.current = { index, pointer: e.pointerId, offset: { x: p.x - start.x, y: p.y - start.y } }
        setMessage('')
        setCandidate({ index, point: start, problem: null })
      },
      onPointerMove(e: PointerEvent<SVGGElement>) {
        const point = target(e)
        if (point) setCandidate({ index, point, problem: blockedBy(plan, index, point) })
      },
      onPointerUp(e: PointerEvent<SVGGElement>) {
        const point = target(e)
        cancel()
        if (point) commit(index, point)
      },
      onLostPointerCapture: cancel,
      onPointerCancel: cancel,
      onKeyDown(e: KeyboardEvent) {
        if (e.key === 'Escape') return cancel()
        if (drag.current) return
        const step = e.shiftKey ? 20 : 5
        const { x, y } = plan.points[index]
        const delta: Record<string, Point> = {
          ArrowUp: { x, y: y - step }, ArrowDown: { x, y: y + step },
          ArrowLeft: { x: x - step, y }, ArrowRight: { x: x + step, y },
        }
        if (!delta[e.key]) return
        e.preventDefault()
        commit(index, delta[e.key])
      },
    }
  }

  return { candidate, handlers, message: candidate?.problem ?? message }
}
