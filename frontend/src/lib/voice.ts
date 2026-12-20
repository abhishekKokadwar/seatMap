/**
 * Dictation with the browser's own speech recognition (Chrome, Edge, Safari). It turns speech
 * into text only; Claude on Bedrock then reads that text like a typed list. No audio is sent
 * to SeatMap.
 */

type Result = { isFinal: boolean; 0: { transcript: string } }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type RecognitionClass = new () => Recognition

const recognition = (): RecognitionClass | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export const canListen = () => typeof window !== 'undefined' && !!recognition()

export type Listening = { stop: () => void }

const ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow it in the browser, or type the list.',
  'service-not-allowed': 'Microphone access was blocked. Allow it in the browser, or type the list.',
  'audio-capture': 'No microphone was found. Type the list instead.',
  network: 'Dictation needs an internet connection. Type the list instead.',
}

/** Start listening; each finished phrase arrives through onWords. Indian English understands Hinglish names best. */
export function listen({ onWords, onEnd, lang = 'en-IN' }: { onWords: (words: string) => void; onEnd: (error?: string) => void; lang?: string }): Listening {
  const Speech = recognition()
  if (!Speech) {
    queueMicrotask(() => onEnd('This browser cannot take dictation. Type the list instead.'))
    return { stop: () => {} }
  }
  const r = new Speech()
  let error: string | undefined
  r.lang = lang
  r.continuous = true
  r.interimResults = false
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const words = e.results[i][0].transcript.trim()
      if (e.results[i].isFinal && words) onWords(words)
    }
  }
  r.onerror = (e) => {
    if (e.error !== 'no-speech' && e.error !== 'aborted') error = ERRORS[e.error] ?? 'Dictation stopped. Type the list instead.'
  }
  r.onend = () => onEnd(error)
  r.start()
  return { stop: () => r.stop() }
}
