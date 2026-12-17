import { useSyncExternalStore } from 'react'

const subscribe = (notify: () => void) => {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

/** Path parts after the `#`, so every screen has its own link on any static host. */
export function useRoute(): string[] {
  return useSyncExternalStore(subscribe, () => window.location.hash).slice(1).split('/').filter(Boolean)
}

export const go = (path: string) => {
  window.location.hash = path
}
