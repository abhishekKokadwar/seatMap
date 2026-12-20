import { describe, expect, it } from 'vitest'
import { newEvent, newGuest, type Guest, type WeddingEvent } from './event'
import { resolveLinks, withLinks } from './links'
import { canListen, listen } from './voice'

const person = (id: string, name: string): Guest => ({ ...newGuest(name), id })
const event = (guests: Guest[], change: Partial<WeddingEvent> = {}): WeddingEvent => ({
  ...newEvent({ name: 'Test', date: '2026-12-20', venue: '' }),
  guests,
  ...change,
})

describe('links found by the reader', () => {
  const existing = [person('m1', 'Meera Shah'), person('m2', 'Meera'), person('m3', 'Meera'), person('r', 'Rohan Gill')]
  const added = [person('d', 'Dadi'), person('v', 'Vikram Chopra')]

  it('match names to new and existing guests, ignoring case and spacing', () => {
    const { links, skipped } = resolveLinks(
      [
        { a: 'dadi', b: 'Meera  Shah', kind: 'together' },
        { a: 'Vikram Chopra', b: 'rohan gill', kind: 'apart' },
      ],
      added,
      existing,
    )
    expect(links).toEqual([
      { a: 'd', b: 'm1', kind: 'together' },
      { a: 'v', b: 'r', kind: 'apart' },
    ])
    expect(skipped).toEqual([])
  })

  it('never guess between two guests with the same name, or invent one', () => {
    const found = [
      { a: 'Dadi', b: 'Meera', kind: 'close' as const },
      { a: 'Dadi', b: 'Nobody', kind: 'knows' as const },
      { a: 'Dadi', b: 'Dadi', kind: 'together' as const },
    ]
    const { links, skipped } = resolveLinks(found, added, existing)
    expect(links).toEqual([])
    expect(skipped).toEqual(found)
  })

  it.each([[existing], [[]]])('skips namesakes across lists and within a batch', (before) => {
    const found = [{ a: 'Rohan Gill', b: 'Dadi', kind: 'knows' as const }]
    const arrivals = [...added, person('r2', ' rohan  GILL ')]
    if (!before.length) arrivals.push(person('r3', 'Rohan Gill'))
    expect(resolveLinks(found, arrivals, before)).toEqual({ links: [], skipped: found })
  })

  it('become rules and wishes, skipping any that clash with rules already set', () => {
    const e = event([...added, ...existing], { apart: [['d', 'm1']] })
    const next = withLinks(e, [
      { a: 'd', b: 'm1', kind: 'together' }, // clashes with "keep apart"
      { a: 'v', b: 'r', kind: 'apart' },
      { a: 'v', b: 'r', kind: 'apart' }, // repeat
      { a: 'd', b: 'v', kind: 'close' },
      { a: 'd', b: 'r', kind: 'avoid' },
    ])
    expect(next.together).toEqual([])
    expect(next.apart).toEqual([['d', 'm1'], ['v', 'r']])
    expect(next.relations).toEqual([
      { a: 'd', b: 'v', kind: 'close' },
      { a: 'd', b: 'r', kind: 'avoid' },
    ])
  })

  it('leave the event untouched when there are none', () => {
    const e = event(added)
    expect(withLinks(e, [])).toBe(e)
  })
})

describe('dictation', () => {
  it('says so instead of failing when the browser cannot listen', async () => {
    expect(canListen()).toBe(false)
    const ended = new Promise<string | undefined>((done) => listen({ onWords: () => {}, onEnd: done }))
    expect(await ended).toMatch(/cannot take dictation/)
  })

  it('passes finished phrases on and explains a blocked microphone', () => {
    const heard: string[] = []
    let ended: string | undefined = 'not yet'
    class Fake {
      lang = ''
      continuous = false
      interimResults = true
      onresult: ((e: unknown) => void) | null = null
      onerror: ((e: { error: string }) => void) | null = null
      onend: (() => void) | null = null
      start() {
        this.onresult?.({
          resultIndex: 0,
          results: [
            { isFinal: true, 0: { transcript: ' Dadi needs a wheelchair ' } },
            { isFinal: false, 0: { transcript: 'and Meera' } },
          ],
        })
        this.onerror?.({ error: 'not-allowed' })
        this.onend?.()
      }
      stop() {}
    }
    ;(window as unknown as { webkitSpeechRecognition: unknown }).webkitSpeechRecognition = Fake
    try {
      expect(canListen()).toBe(true)
      listen({ onWords: (w) => heard.push(w), onEnd: (e) => (ended = e) })
      expect(heard).toEqual(['Dadi needs a wheelchair'])
      expect(ended).toMatch(/Microphone access was blocked/)
    } finally {
      delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    }
  })
})
