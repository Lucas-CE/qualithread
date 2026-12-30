// Install the app from Chrome: keeps the install prompt (beforeinstallprompt) as soon as it arrives, even if the
// home screen is not mounted yet, to offer an "Install" button instead of explaining menus.
import { useSyncExternalStore } from 'react'

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface InstallState {
  /** Open as an installed app (its own window). */
  installed: boolean
  /** Chrome offered to install it: the button can be shown. */
  canPrompt: boolean
}

let deferred: InstallPromptEvent | null = null
let state: InstallState = { installed: false, canPrompt: false }
const listeners = new Set<() => void>()

function update(patch: Partial<InstallState>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

if (typeof window !== 'undefined') {
  state = { installed: window.matchMedia?.('(display-mode: standalone)').matches ?? false, canPrompt: false }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallPromptEvent
    update({ canPrompt: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    update({ installed: true, canPrompt: false })
  })
}

/** Shows Chrome's install dialog. Returns whether the person accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred
  if (!e) return false
  deferred = null
  await e.prompt()
  const { outcome } = await e.userChoice
  update({ canPrompt: false, installed: outcome === 'accepted' || state.installed })
  return outcome === 'accepted'
}

export function useInstall(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
