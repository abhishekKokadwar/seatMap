import { Camera, Sparkles, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { readGuestList } from '../lib/api'
import { shrinkPhoto, toLines } from '../lib/readList'
import { Spinner } from './ui'

type Props = { text: string; onText: (text: string) => void }

/** Read a photographed or messy list with Claude on Amazon Bedrock. Nothing is added until the planner confirms. */
export function PhotoReader({ text, onText }: Props) {
  const [state, setState] = useState<{ reading: boolean; error?: string; unsure?: string[] }>({ reading: false })
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const read = async (input: () => Promise<Parameters<typeof readGuestList>[0]>) => {
    abort.current?.abort()
    const { signal } = (abort.current = new AbortController())
    setState({ reading: true })
    try {
      const result = await readGuestList(await input(), signal)
      if (result.status === 'failed') return setState({ reading: false, error: result.message })
      if (!result.guests.length) return setState({ reading: false, error: 'No guest names were found.' })
      onText(toLines(result.guests))
      setState({ reading: false, unsure: result.unsure })
    } catch (e) {
      if (!signal.aborted) setState({ reading: false, error: (e as Error).message })
    }
  }

  return (
    <div className="photo-reader">
      <div className="pills">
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
        {text.trim() && (
          <button type="button" className="secondary" disabled={state.reading} onClick={() => read(async () => ({ text }))}>
            <Sparkles size={18} aria-hidden /> Tidy this text
          </button>
        )}
      </div>
      <p className="muted small-text">Handwritten lists, screenshots and chat messages work. Claude on Amazon Bedrock reads them; you check every guest before adding.</p>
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
