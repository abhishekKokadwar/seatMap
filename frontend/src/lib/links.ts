import { relationProblem, ruleProblem, type Guest, type WeddingEvent } from './event'

/** What the reader found between guests, by name: soft wishes and firm rules. */
export type LinkKind = 'close' | 'knows' | 'avoid' | 'together' | 'apart'
export type FoundLink = { a: string; b: string; kind: LinkKind }
export type Link = { a: string; b: string; kind: LinkKind }

export const LINK_WORDS: Record<LinkKind, string> = {
  together: 'must sit with',
  apart: 'must be kept apart from',
  close: 'is close to',
  knows: 'knows',
  avoid: 'would rather not sit with',
}

const key = (name: string) => name.split(/\s+/).filter(Boolean).join(' ').toLowerCase()

/**
 * Match across the whole guest list. A name that two guests share is not
 * guessed: the link is left out and reported, so the planner can add it by hand.
 */
export function resolveLinks(found: FoundLink[], added: Guest[], existing: Guest[]) {
  const ids = new Map<string, string | null>()
  for (const g of [...existing, ...added]) {
    const name = key(g.name)
    ids.set(name, ids.has(name) ? null : g.id)
  }
  const links: Link[] = []
  const skipped: FoundLink[] = []
  for (const f of found) {
    const a = ids.get(key(f.a))
    const b = ids.get(key(f.b))
    if (a && b && a !== b) links.push({ a, b, kind: f.kind })
    else skipped.push(f)
  }
  return { links, skipped }
}

/** Add the links the planner kept, skipping any that would clash with rules already set. */
export function withLinks(event: WeddingEvent, links: Link[]): WeddingEvent {
  let next = event
  for (const { a, b, kind } of links) {
    if (kind === 'together' || kind === 'apart') {
      if (!ruleProblem(next, kind, [a, b])) next = { ...next, [kind]: [...next[kind], [a, b]] }
    } else if (!relationProblem(next, kind, a, b)) {
      next = { ...next, relations: [...(next.relations ?? []), { a, b, kind }] }
    }
  }
  return next
}
