import { expect, it } from 'vitest'
import { frameTables, fullHall, MAX_SCALE, pan, zoom } from './camera'
import { H, W } from './layout'

it('keeps the center stable and clamps zoom at both ends', () => {
  const close = zoom(fullHall, W, 2)
  expect(close).toEqual({ scale: 2, x: -W / 2, y: -H / 2 })
  expect(zoom(close, W, 20).scale).toBe(MAX_SCALE)
  expect(zoom(close, W, 0.1)).toEqual(fullHall)
})

it('never pans past the boundaries', () => {
  const view = zoom(fullHall, W, 2)
  expect(pan(view, W, -2 * W, H)).toEqual({ scale: 2, x: -W, y: 0 })
  expect(pan(view, W, W, -2 * H)).toEqual({ scale: 2, x: 0, y: -H })
})

it('fits distant changes and magnifies nearby tables', () => {
  expect(frameTables([{ x: 0, y: 0 }, { x: W, y: H }], W)).toEqual(fullHall)
  expect(frameTables([{ x: W / 2, y: H / 2 }], W).scale).toBeGreaterThan(1)
})
