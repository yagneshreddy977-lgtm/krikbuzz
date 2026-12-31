import { useSyncExternalStore } from 'react'

const visible = () => !document.hidden

function subscribe(listener) {
  document.addEventListener('visibilitychange', listener)
  return () => document.removeEventListener('visibilitychange', listener)
}

export function usePageVisibility() {
  return useSyncExternalStore(subscribe, visible, () => true)
}
