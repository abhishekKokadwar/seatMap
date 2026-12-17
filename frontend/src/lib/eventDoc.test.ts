import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, saveEvent } from './api'
import { newEvent, type WeddingEvent } from './event'
import { EventDoc } from './eventDoc'

vi.mock('./api', async (original) => ({ ...(await original<typeof import('./api')>()), saveEvent: vi.fn() }))
const save = vi.mocked(saveEvent)

const start: WeddingEvent = {
  ...newEvent({ name: 'Old', date: '2026-12-20', venue: '' }),
  seating: { status: 'optimal', assignment: {}, seconds: 1, stale: false },
}
const rename = (name: string) => (e: WeddingEvent) => ({ ...e, name })

beforeEach(() => {
  vi.useFakeTimers()
  save.mockReset().mockImplementation(async (_id, rev) => rev + 1)
})
afterEach(() => vi.useRealTimers())

describe('EventDoc', () => {
  it('saves a burst of edits once, on the revision it loaded', async () => {
    const doc = new EventDoc('e1', 3, start)
    doc.update(rename('A'))
    doc.update(rename('AB'))
    expect(doc.get()).toMatchObject({ event: { name: 'AB' }, save: 'saving' })
    await vi.runAllTimersAsync()
    expect(save.mock.calls.map(([, rev, e]) => [rev, e.name])).toEqual([[3, 'AB']])
    expect(doc.get().save).toBe('saved')
  })

  it('saves an edit made during a save, on the new revision', async () => {
    const doc = new EventDoc('e1', 3, start)
    save.mockImplementationOnce(async (_id, rev) => {
      doc.update(rename('Later'))
      return rev + 1
    })
    doc.update(rename('First'))
    await vi.runAllTimersAsync()
    expect(save.mock.calls.map(([, rev, e]) => [rev, e.name])).toEqual([[3, 'First'], [4, 'Later']])
  })

  it('keeps edits after a failed save and can retry', async () => {
    const doc = new EventDoc('e1', 3, start)
    save.mockRejectedValueOnce(new ApiError(0, 'offline'))
    doc.update(rename('Kept'))
    await vi.runAllTimersAsync()
    expect(doc.get()).toMatchObject({ event: { name: 'Kept' }, save: 'failed' })
    await doc.flush()
    expect(doc.get().save).toBe('saved')
  })

  it('stops saving after a conflict, so it cannot overwrite newer work', async () => {
    const doc = new EventDoc('e1', 3, start)
    save.mockRejectedValueOnce(new ApiError(409, 'changed'))
    doc.update(rename('Mine'))
    await vi.runAllTimersAsync()
    doc.update(rename('Mine again'))
    await vi.runAllTimersAsync()
    await doc.flush()
    expect(save).toHaveBeenCalledTimes(1)
    expect(doc.get().save).toBe('conflict')
  })

  it('marks the seating out of date only when the solver would see a difference', () => {
    const doc = new EventDoc('e1', 3, start)
    doc.update(rename('New name'))
    doc.update((e) => ({ ...e, hall: { ...e.hall, stage: 'left' } }))
    expect(doc.get().event.seating?.stale).toBe(false)
    doc.update((e) => ({ ...e, apart: [['a', 'b']] }))
    expect(doc.get().event.seating?.stale).toBe(true)
  })
})
