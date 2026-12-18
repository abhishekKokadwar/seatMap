import { createContext, useContext, useLayoutEffect, useState } from 'react'

export const Navigation = createContext<Map<string, unknown> | null>(null)

// Lives only as long as this event is open. No guest data goes into browser storage.
export function useRemembered<T>(key: string, initial: T) {
  const memory = useContext(Navigation)
  const [value, setValue] = useState<T>(() => memory?.has(key) ? memory.get(key) as T : initial)
  useLayoutEffect(() => { memory?.set(key, value) }, [memory, key, value])
  return [value, setValue] as const
}

export function useStepScroll(step: string) {
  const [positions] = useState(() => new Map<string, number[]>())
  useLayoutEffect(() => {
    const list = document.querySelector<HTMLElement>('.guest-list')
    const panel = document.querySelector<HTMLElement>('.step-page .panel')
    const [top, row, settings] = positions.get(step) ?? [0, 0, 0]
    if (list) list.scrollTop = row
    if (panel) panel.scrollTop = settings
    if (window.scrollY !== top) window.scrollTo(0, top)
    const save = () => positions.set(step, [window.scrollY, list?.scrollTop ?? 0, panel?.scrollTop ?? 0])
    window.addEventListener('scroll', save, true)
    return () => window.removeEventListener('scroll', save, true)
  }, [positions, step])
}
