import { Accessibility, Flame, Footprints, ThermometerSun, WindArrowDown, type LucideIcon } from 'lucide-react'
import type { Need } from './event'

export type NeedInfo = { key: Need; label: string; icon: LucideIcon; promise: string }

/** In the order shown everywhere. `promise` is what the solver does about it. */
export const NEEDS: NeedInfo[] = [
  { key: 'wheelchair', label: 'Wheelchair', icon: Accessibility, promise: 'always get a wheelchair space' },
  { key: 'needs_accessible', label: 'Step-free', icon: Footprints, promise: 'always sit where there are no steps' },
  { key: 'needs_warm', label: 'Must be warm', icon: Flame, promise: 'always sit at a warm table' },
  { key: 'needs_draught_free', label: 'No draught', icon: WindArrowDown, promise: 'never sit at a draughty table' },
  { key: 'prefers_warm', label: 'Likes warmth', icon: ThermometerSun, promise: 'get a warm table when one is free' },
]
