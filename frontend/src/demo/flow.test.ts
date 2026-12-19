import { describe, expect, it } from 'vitest'
import { counters, initialState, step, stepOf, type Action, type State } from './flow'

const run = (...actions: Action[]) =>
  actions.reduce<State>((state, action) => step(state, action), initialState())
const toBlocked: Action[] = ['generate', 'publish', 'rsvp', 'replan', 'publish', 'request-wheelchair']

describe('demo flow', () => {
  it('walks through the five steps in order', () => {
    const stages = toBlocked.map((_, i) => run(...toBlocked.slice(0, i + 1)).stage)
    expect(stages).toEqual(['drafted', 'published', 'rsvp', 'preview', 'republished', 'blocked'])
    expect(stages.map(stepOf)).toEqual([1, 2, 3, 3, 4, 4])
  })

  it('shows the counters the demo script promises', () => {
    expect(counters(run('generate'))).toEqual({ seated: 396, confirmed: 396, available: 4 })
    expect(counters(run('generate', 'publish', 'rsvp'))).toMatchObject({ seated: 396, confirmed: 400 })
    expect(counters(run('generate', 'publish', 'rsvp', 'replan'))).toEqual({
      seated: 400,
      confirmed: 400,
      available: 0,
    })
  })

  it('keeps v1 published while v2 is only a preview', () => {
    const preview = run('generate', 'publish', 'rsvp', 'replan')
    expect(preview.published?.version).toBe(1)
    expect(preview.draft?.version).toBe(2)
  })

  it('leaves the published plan untouched when a replan is blocked', () => {
    const before = run(...toBlocked.slice(0, -1))
    const after = step(before, 'request-wheelchair')
    expect(after.published).toBe(before.published)
    expect(after.draft).toBeNull()
    expect(after.blocked).toEqual(['9 guests need a wheelchair space; the venue has 8.'])
  })

  it('ignores actions that do not belong to the current step', () => {
    const start = initialState()
    expect(step(start, 'publish')).toBe(start)
    expect(step(start, 'replan')).toBe(start)
  })

  it('restarts from any step', () => {
    expect(step(run(...toBlocked), 'restart')).toEqual(initialState())
  })
})

it('previews the recovered seating before publishing and resets capacity on restart', () => {
  const blocked = run(...toBlocked)
  const preview = step(blocked, 'recover')
  expect(preview.published).toBe(blocked.published)
  expect(preview.blocked).toBeNull()
  expect(counters(preview)).toEqual({ seated: 401, confirmed: 401, available: 0 })
  expect(preview.draft?.assignment).toEqual({ ...blocked.published?.assignment, n5: 'T01' })
  const live = step(preview, 'publish')
  expect(live.published).toBe(preview.draft)
  expect(counters(step(live, 'restart')).available).toBe(400)
})
