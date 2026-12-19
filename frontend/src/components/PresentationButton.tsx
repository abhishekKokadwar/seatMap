import { Maximize, Minimize } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function PresentationButton() {
  const [active, setActive] = useState(false)
  const ownsFullscreen = useRef(false)

  function leaveFullscreen() {
    if (ownsFullscreen.current && document.fullscreenElement === document.documentElement) {
      void document.exitFullscreen().catch(() => {})
    }
    ownsFullscreen.current = false
  }

  function exit() {
    setActive(false)
    leaveFullscreen()
  }

  useEffect(() => {
    function sync() {
      if (ownsFullscreen.current && !document.fullscreenElement) exit()
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) exit()
    }
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('keydown', escape)
      leaveFullscreen()
    }
  }, [])

  function present() {
    setActive(true)
    // Keep the compact layout even inside browsers that block fullscreen.
    if (!document.fullscreenEnabled || document.fullscreenElement) return
    ownsFullscreen.current = true
    void document.documentElement.requestFullscreen().catch(() => {
      ownsFullscreen.current = false
    })
  }

  const Icon = active ? Minimize : Maximize
  return (
    <button type="button" className="secondary small present" aria-pressed={active}
      title={active ? 'Exit presentation (Esc)' : 'Present in fullscreen'}
      onClick={active ? exit : present}>
      <Icon size={16} aria-hidden /> {active ? 'Exit presentation' : 'Present'}
    </button>
  )
}
