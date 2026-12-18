import { LogOut } from 'lucide-react'
import { lazy, Suspense, type ReactNode } from 'react'
import { useRoute } from './lib/route'
import { signOut, useUsername } from './lib/session'
import { Events } from './pages/Events'
import { SignIn } from './pages/SignIn'
import { Workspace } from './pages/Workspace'

const Demo = lazy(() => import('./demo/Demo'))

export default function App() {
  const [page, id, step] = useRoute()
  const username = useUsername()

  if (page === 'demo')
    return (
      <Suspense fallback={<p className="page-note" role="status">Opening the guided example…</p>}>
        <Demo />
      </Suspense>
    )
  if (!username) return <SignIn />
  if (page === 'events' && id)
    return <div className="app planner"><Workspace key={id} id={id} step={step} /></div>
  return (
    <Shell username={username}>
      <Events />
    </Shell>
  )
}

function Shell({ username, children }: { username: string; children: ReactNode }) {
  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          SeatMap
        </a>
        <span className="who">
          Signed in as <strong>{username}</strong>
        </span>
        <button type="button" className="ghost" onClick={signOut}>
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </header>
      {children}
    </div>
  )
}
