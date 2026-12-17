import { ArrowRight, Eye, EyeOff, Snowflake } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Hall } from '../components/Hall'
import { Spinner } from '../components/ui'
import { newGuest, resizeTables, type Assignment } from '../lib/event'
import type { HallSetup } from '../lib/layout'
import { signIn } from '../lib/session'

const setup: HallSetup = { stage: 'top', entrance: 'bottom', dance: 'centre' }
const tables = resizeTables([], 14).map((t, i) => ({
  ...t,
  warm: i < 5,
  draughty: i > 11,
  ...(i === 1 || i === 3 ? { seats: 9, wheelchair_spaces: 1 } : {}),
}))
const guests = Array.from({ length: 126 }, (_, i) => ({ ...newGuest(`Guest ${i}`), wheelchair: i === 1 || i === 3 }))
const seated: Assignment = Object.fromEntries(guests.map((g, i) => [g.id, tables[i % 14].id]))

export function SignIn() {
  const [arrived, setArrived] = useState(false)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    document.title = 'Sign in · SeatMap'
    const t = setTimeout(() => setArrived(true), 500)
    return () => clearTimeout(t)
  }, [])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setBusy(true)
    setError('')
    try {
      await signIn(String(form.get('username')).trim(), String(form.get('password')))
    } catch (e) {
      setError(e instanceof TypeError ? 'Could not reach SeatMap. Check your connection.' : (e as Error).message)
      setBusy(false)
    }
  }

  return (
    <main className="sign-in">
      <section className="sign-in-form">
        <p className="brand">
          <img src="/favicon.svg" alt="" width={32} height={32} /> SeatMap
        </p>
        <h1>The right seat for every guest</h1>
        <p className="lead">
          Plan a winter wedding hall where grandparents stay warm, families sit together and the two uncles stay apart.
        </p>
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="username">Username</label>
            <input id="username" name="username" className="input" autoComplete="username" autoCapitalize="none" required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="password">
              <input
                id="password"
                name="password"
                className="input"
                type={show ? 'text' : 'password'}
                autoComplete="current-password"
                required
              />
              <button type="button" className="icon-button" aria-label={show ? 'Hide password' : 'Show password'} onClick={() => setShow(!show)}>
                {show ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
              </button>
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary wide" disabled={busy}>
            {busy ? <><Spinner /> Signing in…</> : 'Sign in'}
          </button>
        </form>
        <p className="aside">
          No account? <a href="#/demo">See the guided example <ArrowRight size={16} aria-hidden /></a>
        </p>
      </section>
      <section className="sign-in-art" aria-hidden>
        <Snowflake className="flake a" strokeWidth={1} />
        <Snowflake className="flake b" strokeWidth={1} />
        <Snowflake className="flake c" strokeWidth={1} />
        <div className="art-card">
          <Hall setup={setup} tables={tables} guests={guests} assignment={arrived ? seated : {}} stagger />
        </div>
      </section>
    </main>
  )
}
