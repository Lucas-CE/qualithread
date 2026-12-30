// Reminder to save a copy of the project outside the browser (a .qdpx on disk).
// The project and its automatic backups live in the browser storage: if the site's data is deleted, they go
// together. We keep track (per project, in this browser) of since when there is work that exists only here, and
// remind the person once that work has reached a certain age.

import { locale, tr } from '../i18n.ts'

export const HOUR_MS = 60 * 60 * 1000
export const DAY_MS = 24 * HOUR_MS
/** Age of the work without a copy on disk from which we remind. */
export const DUE_AFTER_MS = {
  /** no copy was ever saved: remind early, so the person learns how it works */
  firstTime: HOUR_MS,
  /** some copy was already saved: every three days of work */
  usual: 3 * DAY_MS,
}
/** "Later" postpones the reminder one day. */
export const SNOOZE_MS = DAY_MS

export interface DiskCopy {
  /** last .qdpx copy downloaded (verified) */
  lastCopyAt?: number
  /** first change that is not yet in any copy on disk */
  pendingSince?: number
  /** "Later": do not remind before this */
  snoozedUntil?: number
}

export function noteChange(s: DiskCopy, now: number): DiskCopy {
  return s.pendingSince ? s : { ...s, pendingSince: now }
}

export function noteCopy(now: number): DiskCopy {
  return { lastCopyAt: now }
}

export function snooze(s: DiskCopy, now: number): DiskCopy {
  return { ...s, snoozedUntil: now + SNOOZE_MS }
}

export function reminderDue(s: DiskCopy, now: number): boolean {
  if (!s.pendingSince) return false
  if (s.snoozedUntil && now < s.snoozedUntil) return false
  return now - s.pendingSince >= (s.lastCopyAt ? DUE_AFTER_MS.usual : DUE_AFTER_MS.firstTime)
}

/** "from today", "since yesterday" or "since December 14": since when there is work without a copy. */
export function pendingLabel(since: number, now: number): string {
  const day = (t: number) => {
    const d = new Date(t)
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  }
  const days = Math.round((day(now) - day(since)) / DAY_MS)
  if (days <= 0) return tr('from today', 'de hoy')
  if (days === 1) return tr('since yesterday', 'desde ayer')
  const date = new Date(since).toLocaleDateString(locale, { day: 'numeric', month: 'long' })
  return tr(`since ${date}`, `desde el ${date}`)
}

type Store = Pick<Storage, 'getItem' | 'setItem'>
const key = (projectId: string) => `copia-en-disco:${projectId}`
// Stored key: it stays in Spanish, or the reminders already saved would be lost.

export function loadDiskCopy(projectId: string, store: Store = localStorage): DiskCopy {
  try {
    const raw = JSON.parse(store.getItem(key(projectId)) ?? '{}') as DiskCopy
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
    return { lastCopyAt: num(raw.lastCopyAt), pendingSince: num(raw.pendingSince), snoozedUntil: num(raw.snoozedUntil) }
  } catch {
    return {}
  }
}

export function saveDiskCopy(projectId: string, s: DiskCopy, store: Store = localStorage) {
  try {
    store.setItem(key(projectId), JSON.stringify(s))
  } catch {
    // storage full or blocked: the reminder is simply not remembered
  }
}
