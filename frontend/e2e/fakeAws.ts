import type { Publication } from '../src/lib/event'
import type { Page, Route } from '@playwright/test'
import type { SolverResult, WeddingEvent } from '../src/lib/event'

/** Seat guests in order at the first table with a fitting place. Enough for the screens, not a real solver. */
function seatInOrder({ guests, tables, locks = {} }: Pick<WeddingEvent, 'guests' | 'tables' | 'locks'>): SolverResult {
  const need = guests.filter((g) => g.wheelchair).length
  const have = tables.reduce((n, t) => n + t.wheelchair_spaces, 0)
  if (need > have)
    return { status: 'infeasible', messages: [`${need} guests need a wheelchair space; the venue has ${have}.`] }
  const free = tables.map((t) => ({ id: t.id, seats: t.seats, spaces: t.wheelchair_spaces }))
  const assignment: Record<string, string> = {}
  const ordered = [...guests].sort((a, b) => Number(b.id in locks) - Number(a.id in locks))
  for (const g of ordered) {
    const kind = g.wheelchair ? 'spaces' : 'seats'
    const table = free.find((t) => t[kind] > 0 && (!locks[g.id] || locks[g.id] === t.id))
    if (!table) return { status: 'infeasible', messages: ['No suitable table.'] }
    table[kind]--
    assignment[g.id] = table.id
  }
  return { status: 'feasible', assignment, messages: [] }
}

/** Stand in for Cognito and the SeatMap API, so browser tests need no AWS account. */
/** Stands in for Claude on Bedrock: a photo reads as two guests, text as one per line. */
function readList(input: { text?: string; image?: { data: string }; known?: string[] }) {
  const none = { household: '', wheelchair: false, needs_accessible: false, needs_draught_free: false, needs_warm: false, prefers_warm: false }
  if (input.image) {
    return {
      status: 'done',
      guests: [
        { ...none, name: 'Savitri Sharma', household: 'Sharma', wheelchair: true },
        { ...none, name: 'Shanti Sharma', household: 'Sharma', needs_draught_free: true },
      ],
      knows: [],
      unsure: ['The last line is smudged.'],
    }
  }
  if (input.text?.startsWith('Dadi')) {
    // A spoken sentence: two new guests, rules that point at guests already on the event.
    return {
      status: 'done',
      guests: [
        { ...none, name: 'Dadi', household: 'Sharma', wheelchair: true },
        { ...none, name: 'Vikram Chopra', household: 'Chopra' },
      ],
      knows: [{ a: 'Vikram Chopra', b: 'Dadi', kind: 'knows' }],
      rules: [
        { a: 'Dadi', b: 'Meera Shah', kind: 'together' },
        { a: 'Vikram Chopra', b: 'Rohan Gill', kind: 'apart' },
      ],
      unsure: ["What is Dadi's name?"],
    }
  }
  const names = (input.text ?? '').split(/\n|,/).map((n) => n.trim()).filter(Boolean)
  return { status: 'done', guests: names.map((name) => ({ ...none, name })), knows: [], unsure: [] }
}

export async function fakeAws(page: Page, simulate?: (event: Pick<WeddingEvent, 'guests' | 'tables' | 'together' | 'apart'> & { repair: boolean; baseVersion?: number }, result: SolverResult) => SolverResult) {
  const events = new Map<string, { rev: number; event: WeddingEvent }>()
  const publications = new Map<string, Publication>()
  const runs = new Map<string, SolverResult>()
  const imports = new Map<string, unknown>()
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
  const reply = (route: Route, status: number, json: unknown) => route.fulfill({ status, json, headers: cors })

  await page.route('https://cognito-idp.*.amazonaws.com/', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
    if (!route.request().headers()['x-amz-target'].endsWith('InitiateAuth')) return reply(route, 200, {})
    const { PASSWORD } = route.request().postDataJSON().AuthParameters
    return PASSWORD === 'let-me-in'
      ? reply(route, 200, { AuthenticationResult: { AccessToken: 'token', RefreshToken: 'refresh', ExpiresIn: 3600 } })
      : reply(route, 400, { __type: 'NotAuthorizedException' })
  })

  await page.route('https://api.seatmap.test/**', (route) => {
    const request = route.request()
    const method = request.method()
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    if (request.headers().authorization !== 'Bearer token') return reply(route, 401, {})
    const [, kind, id, action] = new URL(request.url()).pathname.split('/')

    if (kind === 'imports') {
      if (method === 'GET') return reply(route, 200, { state: 'done', result: imports.get(id) })
      const input = request.postDataJSON()
      if (input.text === 'one list too many')
        return reply(route, 429, { error: 'You have read 30 lists today. Type the rest in, or try tomorrow.' })
      imports.set(`read-${imports.size}`, readList(input))
      return reply(route, 202, { id: `read-${imports.size - 1}` })
    }
    if (kind === 'seatings') {
      if (method === 'GET') return reply(route, 200, { state: 'done', result: runs.get(id) })
      const input = request.postDataJSON()
      const result = seatInOrder(input)
      runs.set(`run-${runs.size}`, simulate?.(input, result) ?? result)
      return reply(route, 202, { id: `run-${runs.size - 1}` })
    }
    if (!id) {
      const summary = [...events].map(([id, { event: e }]) => ({
        id,
        name: e.name,
        date: e.date,
        venue: e.venue,
        guests: e.guests.length,
        tables: e.tables.length,
        seated: !!e.seating,
      }))
      return reply(route, 200, { events: summary })
    }
    const stored = events.get(id)
    if (action === 'published') {
      if (!stored) return reply(route, 404, { error: 'event not found' })
      if (method === 'POST') {
        const version = publications.get(id)?.version ?? 0
        if (request.postDataJSON().baseVersion !== version) return reply(route, 409, { error: 'Stale plan' })
        if (request.postDataJSON().rev !== stored.rev || !stored.event.seating || stored.event.seating.stale)
          return reply(route, 409, { error: 'Generate current seating' })
        publications.set(id, {
          version: version + 1,
          guests: stored.event.guests.map(({ id, name, wheelchair }) => ({ id, name, wheelchair })),
          assignment: { ...stored.event.seating.assignment },
        })
      }
      return reply(route, 200, { publication: publications.get(id) ?? null })
    }
    if (method === 'PUT') {
      const { rev, event } = request.postDataJSON()
      if (rev !== (stored?.rev ?? 0)) return reply(route, 409, { error: 'this event was changed somewhere else' })
      events.set(id, { rev: rev + 1, event })
      return reply(route, 200, { rev: rev + 1 })
    }
    if (method === 'DELETE') {
      events.delete(id)
      return reply(route, 200, {})
    }
    return stored ? reply(route, 200, stored) : reply(route, 404, { error: 'event not found' })
  })
  return { events }
}
