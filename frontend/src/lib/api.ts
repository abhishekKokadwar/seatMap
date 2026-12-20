import { solverInput, type Publication, type EventSummary, type SolverResult, type WeddingEvent } from './event'
import { accessToken, endSession } from './session'

const API = import.meta.env.VITE_API_URL
const POLL_MS = 1500
const GIVE_UP_MS = 120_000

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = await accessToken()
  let reply: Response
  try {
    reply = await fetch(`${API}${path}`, {
      method,
      signal,
      headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    signal?.throwIfAborted()
    throw new ApiError(0, 'Could not reach SeatMap. Check your connection and try again.')
  }
  if (reply.ok) return reply.json()
  if (reply.status === 401) endSession()
  const { error } = await reply.json().catch(() => ({}))
  // API Gateway's throttle sends no error text; the daily read allowance does.
  if (reply.status === 429) throw new ApiError(429, error ?? 'SeatMap is busy. Wait a few seconds, then try again.')
  throw new ApiError(reply.status, error ?? 'Something went wrong on our side. Try again in a moment.')
}

export const listEvents = () => call<{ events: EventSummary[] }>('GET', '/events').then((r) => r.events)
export const loadEvent = (id: string) => call<{ rev: number; event: WeddingEvent }>('GET', `/events/${id}`)
export const deleteEvent = (id: string) => call('DELETE', `/events/${id}`)
export const saveEvent = (id: string, rev: number, event: WeddingEvent) =>
  call<{ rev: number }>('PUT', `/events/${id}`, { rev, event }).then((r) => r.rev)

export async function createEvent(event: WeddingEvent): Promise<string> {
  const id = crypto.randomUUID()
  await saveEvent(id, 0, event)
  return id
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** Start a run on AWS and poll until it finishes. */
export async function solve(eventId: string, event: WeddingEvent, signal: AbortSignal, baseVersion?: number): Promise<SolverResult> {
  const { id } = await call<{ id: string }>('POST', '/seatings', { event_id: eventId, ...solverInput(event), repair: !!baseVersion, baseVersion }, signal)
  const deadline = Date.now() + GIVE_UP_MS
  while (Date.now() < deadline) {
    await wait(POLL_MS)
    signal.throwIfAborted()
    const run = await call<{ state: string; result: SolverResult }>('GET', `/seatings/${id}`, undefined, signal)
    if (run.state === 'done') return run.result
    if (run.state === 'failed') break
  }
  throw new ApiError(500, 'The solver did not finish. Your event is safe; try generating again.')
}

export const loadPublished = (id: string, signal?: AbortSignal) =>
  call<{ publication: Publication | null }>('GET', `/events/${id}/published`, undefined, signal)

export const publishPlan = (id: string, rev: number, baseVersion = 0) =>
  call<{ publication: Publication }>('POST', `/events/${id}/published`, { rev, baseVersion })

export type ReadGuest = {
  name: string
  household: string
  wheelchair: boolean
  needs_accessible: boolean
  needs_draught_free: boolean
  needs_warm: boolean
  prefers_warm: boolean
}
export type ReadList =
  | {
      status: 'done'
      guests: ReadGuest[]
      knows: { a: string; b: string; kind: 'close' | 'knows' | 'avoid' }[]
      rules?: { a: string; b: string; kind: 'together' | 'apart' }[]
      unsure: string[]
    }
  | { status: 'failed'; message: string }

type ReadInput = ({ text: string } | { image: { media_type: string; data: string } }) & { known?: string[] }

/** The configured reader processes a photo or messy text; the planner reviews before adding. */
export async function readGuestList(input: ReadInput, signal: AbortSignal): Promise<ReadList> {
  const { id } = await call<{ id: string }>('POST', '/imports', input, signal)
  const deadline = Date.now() + GIVE_UP_MS
  while (Date.now() < deadline) {
    await wait(POLL_MS)
    signal.throwIfAborted()
    const run = await call<{ state: string; result: ReadList }>('GET', `/imports/${id}`, undefined, signal)
    if (run.state === 'done') return run.result
    if (run.state === 'failed') break
  }
  throw new ApiError(500, 'The list could not be read this time. Try again, or type it in.')
}
