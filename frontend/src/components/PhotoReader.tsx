import { Camera, Mic, MicOff, Sparkles, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { readGuestList } from '../lib/api'
import type { FoundLink } from '../lib/links'
import { shrinkPhoto, toLines } from '../lib/readList'
import { listen, canListen, type Listening } from '../lib/voice'
import { Spinner } from './ui'

type Props = {
  gemini?: boolean
  text: string
  onText: (text: string) => void
  /** Names already on the event, so "Dadi sits with Meera" can point at an existing Meera. */
  known?: string[]
  /** Rules and wishes found between guests, by name; the planner reviews them before adding. */
  onFound?: (links: FoundLink[]) => void
}

/** Read a photographed list, messy text or spoken sentences with the configured reader. Nothing is added until the planner confirms. */
export function PhotoReader({ gemini, text, onText, known = [], onFound }: Props) {
  const [synthetic, confirmSynthetic] = useState(false)
  const [state, setState] = useState<{ reading: boolean; error?: string; unsure?: string[] }>({ reading: false })
  const [mic, setMic] = useState<Listening | null>(null)
  const abort = useRef<AbortController | null>(null)
  const latest = useRef(text) // dictation appends to whatever is in the box by then
  useEffect(() => {
    latest.current = text
  }, [text])
  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => () => mic?.stop(), [mic])

  const read = async (input: () => Promise<Parameters<typeof readGuestList>[0]>) => {
    abort.current?.abort()
    mic?.stop()
    const { signal } = (abort.current = new AbortController())
    setState({ reading: true })
    try {
      const result = await readGuestList({ ...(await input()), ...(known.length ? { known } : {}) }, signal)
      if (result.status === 'failed') return setState({ reading: false, error: result.message })
      if (!result.guests.length && !result.rules?.length && !result.knows.length)
        return setState({ reading: false, error: 'No guest names were found.' })
      onText(toLines(result.guests))
      onFound?.([...(result.rules ?? []), ...result.knows])
      setState({ reading: false, unsure: result.unsure })
    } catch (e) {
      if (!signal.aborted) setState({ reading: false, error: (e as Error).message })
    }
  }

  const toggleMic = () => {
    if (mic) return mic.stop()
    setState({ reading: false })
    const session = listen({
      onWords: (words) => onText(latest.current.trim() ? `${latest.current.trimEnd()} ${words}` : words),
      onEnd: (error) => {
        setMic(null)
        if (error) setState({ reading: false, error })
      },
    })
    setMic(session)
  }

  return (
    <div className="photo-reader">
      {gemini && (
        <label>
          <input type="checkbox" checked={synthetic} disabled={state.reading}
            onChange={e => confirmSynthetic(e.target.checked)} />
          I am using fictional data only. Gemini may use submissions to improve its products.
        </label>
      )}
      {(!gemini || synthetic) && <div className="pills">
        <label className={`button secondary file${state.reading ? ' disabled' : ''}`}>
          <Camera size={18} aria-hidden /> Read a photo of a list
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={state.reading}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) read(async () => ({ image: await shrinkPhoto(file) }))
            }}
          />
        </label>
        {canListen() && (
          <button type="button" className="secondary" disabled={state.reading} aria-pressed={!!mic} onClick={toggleMic}>
            {mic ? <MicOff size={18} aria-hidden /> : <Mic size={18} aria-hidden />} {mic ? 'Stop listening' : 'Speak the list'}
          </button>
        )}
        {text.trim() && (
          <button type="button" className="secondary" disabled={state.reading} onClick={() => read(async () => ({ text }))}>
            <Sparkles size={18} aria-hidden /> Tidy this text
          </button>
        )}
      </div>}
      <p className="muted small-text">{gemini
        ? 'Up to 20 fictional guests per request. Each photo selection or text cleanup uses Gemini quota.'
        : 'Handwritten lists, screenshots, chat messages and plain sentences work, like “Dadi needs a wheelchair and must sit with Meera; keep Vikram away from Rohan”. Claude on Amazon Bedrock reads them; you check every guest and rule before adding.'}</p>
      {mic && <p role="status"><Spinner /> Listening… speak names, families, needs and who sits with whom.</p>}
      {state.reading && <p role="status"><Spinner /> Reading the list…</p>}
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {!!state.unsure?.length && (
        <div className="warn-text" role="status">
          <TriangleAlert size={16} aria-hidden />
          <span>Please check: {state.unsure.join(' ')}</span>
        </div>
      )}
    </div>
  )
}
