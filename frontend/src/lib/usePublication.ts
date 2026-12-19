import type { Publication } from './event'
import { useEffect, useState } from 'react'
import { loadPublished, publishPlan } from './api'

export function usePublication(eventId: string) {
  const [plan, setPlan] = useState<Publication | null>(null)
  const [loading, setLoading] = useState(true)
  const [publishing, setPublishing] = useState(false)
  const [confirmed, setConfirmed] = useState<number | null>(null)
  useEffect(() => {
    if (confirmed === null) return
    const timer = setTimeout(() => setConfirmed(null), 5000)
    return () => clearTimeout(timer)
  }, [confirmed])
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
    setPublishing(true)
    try {
      const result = await publishPlan(eventId, revision, plan?.version)
      setPlan(result.publication)
      setConfirmed(result.publication.version)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setPublishing(false)
      setLoading(false)
    }
  }

  function retry() {
    setError('')
    setLoading(true)
    setAttempt((n) => n + 1)
  }
  return { plan, loading, publishing, error, retry, publish, confirmed }
}
