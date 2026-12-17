import type { Publication } from './event'
import { useEffect, useState } from 'react'
import { loadPublished, publishPlan } from './api'

export function usePublication(eventId: string) {
  const [plan, setPlan] = useState<Publication | null>(null)
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    loadPublished(eventId, controller.signal)
      .then(({ publication }) => { if (!controller.signal.aborted) setPlan(publication) })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [eventId, attempt])

  async function publish(revision: number | null) {
    if (revision === null || loading) return
    setLoading(true)
    try {
      setPlan((await publishPlan(eventId, revision, plan?.version)).publication)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }

  function retry() {
    setError('')
    setLoading(true)
    setAttempt((n) => n + 1)
  }
  return { plan, loading, error, retry, publish }
}
