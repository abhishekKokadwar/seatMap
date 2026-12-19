import type { Assignment } from '../lib/event'
import { scenario as demo, type Scenario } from './scenario'

export type Plan = { version: number; assignment: Assignment }

export type Stage =
  | 'start' // nothing seated yet
  | 'drafted' // v1 generated, not published
  | 'published' // v1 live for ushers
  | 'rsvp' // late RSVP received, v1 still live
  | 'preview' // v2 previewed, v1 still live
  | 'republished' // v2 live
  | 'recovered'
  | 'resolved'
  | 'blocked' // impossible request explained, v2 still live

export type Action = 'generate' | 'publish' | 'rsvp' | 'replan' | 'request-wheelchair' | 'recover' | 'restart'

export type State = {
  stage: Stage
  confirmed: string[]
  published: Plan | null
  draft: Plan | null
  blocked: string[] | null
}

export const STEPS = ['Seat', 'Publish', 'Late RSVP', 'Replan', 'Edge case'] as const

const STEP_OF: Record<Stage, number> = {
  start: 0,
  drafted: 1,
  published: 2,
  rsvp: 3,
  preview: 3,
  republished: 4,
  blocked: 4,
  recovered: 4,
  resolved: 4,
}

export const stepOf = (stage: Stage) => STEP_OF[stage]

export function initialState(s: Scenario = demo): State {
  const late = new Set([...s.late_rsvp, s.blocked_request])
  return {
    stage: 'start',
    confirmed: s.guests.filter((g) => !late.has(g.id)).map((g) => g.id),
    published: null,
    draft: null,
    blocked: null,
  }
}

/** Invalid actions for the current stage leave the state unchanged. */
export function step(state: State, action: Action, s: Scenario = demo): State {
  switch (`${state.stage}:${action}`) {
    case 'start:generate':
      return { ...state, stage: 'drafted', draft: { version: 1, assignment: s.v1.assignment } }
    case 'drafted:publish':
    case 'preview:publish':
      return {
        ...state,
        stage: state.draft!.version === 1 ? 'published' : 'republished',
        published: state.draft,
        draft: null,
      }
    case 'published:rsvp':
      return { ...state, stage: 'rsvp', confirmed: [...state.confirmed, ...s.late_rsvp] }
    case 'rsvp:replan':
      return { ...state, stage: 'preview', draft: { version: 2, assignment: s.v2.assignment } }
    case 'republished:request-wheelchair':
      return {
        ...state,
        stage: 'blocked',
        confirmed: [...state.confirmed, s.blocked_request],
        blocked: s.blocked.messages,
      }
    case 'blocked:recover':
      return {
        ...state, stage: 'recovered', blocked: null,
        draft: {
          version: 3,
          assignment: { ...state.published!.assignment, [s.blocked_request]: s.recovery.table },
        },
      }
    case 'recovered:publish':
      return { ...state, stage: 'resolved', published: state.draft, draft: null }
    default:
      return action === 'restart' ? initialState(s) : state
  }
}

export function hallTables(state: State, s: Scenario = demo) {
  if (state.stage !== 'recovered' && state.stage !== 'resolved') return s.tables
  return s.tables.map(t => t.id === s.recovery.table
    ? { ...t, wheelchair_spaces: t.wheelchair_spaces + 1 } : t)
}

/** Counters for the plan on screen: the draft when there is one, else the published plan. */
export function counters(state: State, s: Scenario = demo) {
  const plan = state.draft ?? state.published
  const seats = hallTables(state, s).reduce((n, t) => n + t.seats + t.wheelchair_spaces, 0)
  const assigned = plan ? Object.keys(plan.assignment).length : 0
  const seated = plan ? state.confirmed.filter((id) => id in plan.assignment).length : 0
  return { seated, confirmed: state.confirmed.length, available: seats - assigned }
}
