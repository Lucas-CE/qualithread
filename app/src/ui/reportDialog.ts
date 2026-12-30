// State of "Report a problem": open the dialog from anywhere (bar, home, ⌘K, error screen) and know whether there
// were new errors since the last report (for a discreet dot, without notices).

import { useSyncExternalStore } from 'react'
import { errorEntries, seenUntil, subscribeErrors } from '../diagnostics/errorLog.ts'

let open = false
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

export function openReport() {
  open = true
  emit()
}

export function closeReport() {
  open = false
  emit()
}

export function useReportOpen(): boolean {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => open,
  )
}

/** Recorded errors (oldest first); updates on its own. */
export function useErrorEntries() {
  return useSyncExternalStore(subscribeErrors, errorEntries)
}

/** Were there real errors (not just console messages) after the last report? */
export function useUnseenErrors(): boolean {
  const entries = useErrorEntries()
  const seen = useSyncExternalStore(subscribeErrors, seenUntil)
  return entries.some((e) => e.kind !== 'consola' && e.at > seen)
}
