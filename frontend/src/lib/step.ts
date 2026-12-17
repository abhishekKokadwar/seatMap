import type { WeddingEvent } from './event'
import type { Change } from './eventDoc'

/** What every editing step gets from the workspace. */
export type StepProps = {
  event: WeddingEvent
  update: (change: Change) => void
  /** For edits that add or remove a lot: shows a message with an Undo button. */
  updateWithUndo: (label: string, change: Change) => void
  nextHref: string
}
