import { describe, expect, it } from 'vitest'
import { blockedBy, positionedHall, H, layoutHall, nearDoor, nearest, stretch, W, type Dance, type Side } from './layout'

const sides: Side[] = ['top', 'right', 'bottom', 'left']
const dances: Dance[] = ['centre', 'stage', 'none']

describe('layoutHall', () => {
  it('fits every table inside the hall with no overlaps, for any setup and size', () => {
    for (const stage of sides)
      for (const entrance of sides)
        for (const dance of dances)
          for (const count of [1, 2, 7, 12, 40, 63, 100]) {
            const { points, radius, dance: floor, stage: s } = layoutHall({ stage, entrance, dance }, count)
            const label = `${stage}/${entrance}/${dance}/${count}`
            expect(points, label).toHaveLength(count)
            for (const [i, p] of points.entries()) {
              expect(p.x - radius, label).toBeGreaterThan(20)
              expect(p.x + radius, label).toBeLessThan(W - 20)
              expect(p.y - radius, label).toBeGreaterThan(20)
              expect(p.y + radius, label).toBeLessThan(H - 20)
              for (const q of points.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y), label).toBeGreaterThanOrEqual(2 * radius - 0.01)
              for (const r of [floor, s])
                if (r) expect(p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h, label).toBe(false)
            }
          }
  })

  it('centres a last row that is not full', () => {
    const { points } = layoutHall({ stage: 'top', entrance: 'bottom', dance: 'none' }, 40)
    const last = points.filter((p) => p.y === points.at(-1)!.y)
    expect(last.reduce((n, p) => n + p.x, 0) / last.length).toBeCloseTo(W / 2)
  })

  it('keeps every table in its row when drawn wider', () => {
    const plan = layoutHall({ stage: 'top', entrance: 'left', dance: 'centre' }, 40)
    const wide = stretch(plan, 1500)
    expect(wide.points.map((p) => p.y)).toEqual(plan.points.map((p) => p.y))
    expect(wide.points.map((p) => p.x)).toEqual(plan.points.map((p) => p.x * 1.5))
    expect(wide.radius).toBe(plan.radius)
  })

  it('picks the row along a wall', () => {
    const plan = layoutHall({ stage: 'top', entrance: 'bottom', dance: 'centre' }, 12)
    const stage = nearest('top', plan)
    expect(stage).toContain(0)
    expect(nearest('bottom', plan)).toContain(11)
    expect(new Set(stage.map((i) => plan.points[i].y)).size).toBe(1)
  })

  it('tells the tables by the door from the row by the stage, even on the same wall', () => {
    const plan = layoutHall({ stage: 'left', entrance: 'left', dance: 'none' }, 20)
    const row = nearest('left', plan)
    const door = nearDoor(plan)
    expect(door.length).toBeGreaterThan(0)
    expect(door.length).toBeLessThan(row.length)
    expect(door).toContain(row.at(-1)) // the door is at the far end of that wall
    expect(door).not.toContain(row[0])
  })
})

describe('manual table placement', () => {
  const setup = { stage: 'top', entrance: 'bottom', dance: 'centre' } as const
  const tables = [{ id: 'T01' }, { id: 'T02' }]
  const plan = positionedHall(setup, tables)
  it.each([
    [5, 300, 'inside'], [500, 75, 'stage'], [500, 360, 'dance floor'],
    [500, 649, 'entrance'], [NaN, 320, 'inside'],
  ] as const)('blocks a chair ring at %s, %s', (x, y, reason) => {
    expect(blockedBy(plan, 0, { x, y })).toContain(reason)
  })

  it('ignores the moving table but protects its neighbours including chairs', () => {
    const [a, b] = plan.points
    expect(blockedBy(plan, 0, a)).toBeNull()
    expect(blockedBy(plan, 0, { ...b, x: b.x - 2 * plan.radius + 1 })).toContain('another table')
    expect(positionedHall({ ...setup, positions: { T01: b } }, tables)).toEqual(plan)
  })

  it('preserves moves by ID, including a vacated spot, across map widths', () => {
    const positions = { T02: { x: 120, y: 500 }, T01: plan.points[1] }
    const moved = positionedHall({ ...setup, positions }, tables)
    expect(moved.points).toEqual([positions.T01, positions.T02])
    expect(stretch(moved, 1500).points[1]).toEqual({ x: 180, y: 500 })
  })
})
