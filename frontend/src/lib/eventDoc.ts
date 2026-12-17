import { ApiError, saveEvent } from './api'
import { sameSolverInput, type WeddingEvent } from './event'

export type SaveState = 'saved' | 'saving' | 'failed' | 'conflict'
export type Snapshot = { event: WeddingEvent; save: SaveState }
export type Change = (event: WeddingEvent) => WeddingEvent

const SAVE_DELAY_MS = 700

/** One open event: edits apply at once and are saved in the background, one save at a time. */
export class EventDoc {
  readonly id: string
  private rev: number
  private snapshot: Snapshot
  private stored: WeddingEvent
  private timer: ReturnType<typeof setTimeout> | undefined
  private draining: Promise<void> | null = null
  private listeners = new Set<() => void>()

  constructor(id: string, rev: number, event: WeddingEvent) {
    this.id = id
    this.rev = rev
    this.stored = event
    this.snapshot = { event, save: 'saved' }
  }

  subscribe = (notify: () => void) => {
    this.listeners.add(notify)
    return () => void this.listeners.delete(notify)
  }

  get revision() { return this.rev }

  get = () => this.snapshot

  private set(next: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...next }
    for (const notify of this.listeners) notify()
  }

  update = (change: Change) => {
    const before = this.snapshot.event
    let event = change(before)
    if (event === before) return
    // Edits to what the solver reads outdate the seating; a newly set seating speaks for itself.
    if (event.seating && event.seating === before.seating && !sameSolverInput(before, event))
      event = { ...event, seating: { ...event.seating, stale: true } }
    const conflict = this.snapshot.save === 'conflict'
    this.set({ event, save: conflict ? 'conflict' : 'saving' })
    if (conflict) return // saving again would keep failing; the user has to reload
    clearTimeout(this.timer)
    this.timer = setTimeout(this.flush, SAVE_DELAY_MS)
  }

  /** Save now, without waiting for a pause in editing. */
  flush = (): Promise<void> => {
    clearTimeout(this.timer)
    return (this.draining ??= this.drain().finally(() => (this.draining = null)))
  }

  private async drain() {
    if (this.snapshot.save === 'conflict') return
    while (this.stored !== this.snapshot.event) {
      const sending = this.snapshot.event
      this.set({ save: 'saving' })
      try {
        this.rev = await saveEvent(this.id, this.rev, sending)
        this.stored = sending
      } catch (e) {
        this.set({ save: e instanceof ApiError && e.status === 409 ? 'conflict' : 'failed' })
        return
      }
    }
    this.set({ save: 'saved' })
  }
}
