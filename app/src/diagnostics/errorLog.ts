// Error log for "Report a problem": the last 30, already clean (without project contents), in memory and in
// localStorage so they survive a reload or closing Chrome. They are never sent anywhere: they only leave if the
// person copies or downloads the report.

import { tr } from '../i18n.ts'
import { errorType, scrubMessage, scrubStack, type ProjectSecrets } from './scrub.ts'

/** Where it came from: uncaught error, rejected promise, console.error, rendering error, on-screen notice. The values are saved: KIND_LABEL in report.ts has their text. */
export type ErrorKind = 'error' | 'promesa' | 'consola' | 'pantalla' | 'aviso'

export interface ErrorEntry {
  /** date and time (ISO) of the last time */
  at: string
  kind: ErrorKind
  /** class of the error ("TypeError") */
  type: string
  /** clean message */
  message: string
  /** lines of our code, clean */
  frames: string[]
  /** tab the person was in (only the name of the tab) */
  where?: string
  /** times in a row the same thing happened */
  count: number
  /** id of the page load (to know what happened before reloading) */
  load: string
}

export const MAX_ENTRIES = 30
/** Errors older than this are forgotten. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000
/** The same error within this time is counted instead of repeated. */
const SAME_WITHIN_MS = 60 * 1000

/** Adds an error at the end (the same one as just now is counted), keeps the last `max` and forgets the very old ones. */
export function pushEntry(list: ErrorEntry[], entry: ErrorEntry, max = MAX_ENTRIES): ErrorEntry[] {
  const last = list.at(-1)
  if (last && last.kind === entry.kind && last.type === entry.type && last.message === entry.message && Date.parse(entry.at) - Date.parse(last.at) < SAME_WITHIN_MS)
    return [...list.slice(0, -1), { ...last, at: entry.at, count: last.count + entry.count }]
  const now = Date.parse(entry.at)
  return [...list.filter((e) => now - Date.parse(e.at) < MAX_AGE_MS), entry].slice(-max)
}

/** Turns anything thrown into a clean entry. */
export function toEntry(
  thrown: unknown,
  kind: ErrorKind,
  ctx: { origin: string; secrets?: ProjectSecrets; where?: string; load: string; now?: Date; componentStack?: string },
): ErrorEntry {
  const raw =
    thrown instanceof Error || (thrown && typeof thrown === 'object' && 'message' in thrown)
      ? String((thrown as { message: unknown }).message)
      : typeof thrown === 'string'
        ? thrown
        : thrown === undefined
          ? ''
          : `[${typeof thrown}]`
  const stack = thrown && typeof thrown === 'object' && 'stack' in thrown ? String((thrown as { stack: unknown }).stack) : undefined
  return {
    at: (ctx.now ?? new Date()).toISOString(),
    kind,
    type: errorType(thrown),
    message: scrubMessage(raw, { origin: ctx.origin, secrets: ctx.secrets }),
    // If it failed while rendering, the first lines of the stack and then the components (which part of the screen it was).
    frames: ctx.componentStack
      ? [...scrubStack(stack, ctx.origin, 2), ...scrubStack(ctx.componentStack, ctx.origin, 4).map((f) => `${tr('component', 'componente')} ${f}`)]
      : scrubStack(stack, ctx.origin),
    where: ctx.where,
    count: 1,
    load: ctx.load,
  }
}

/** For console.error(a, b, c): the first Error gives type and stack; the texts are joined; objects are left out. */
export function consoleArgs(args: unknown[]): unknown {
  const err = args.find((a) => a instanceof Error) as Error | undefined
  const text = args
    .filter((a) => a !== err)
    .map((a) => (typeof a === 'string' ? a.replace(/%[sdifoOc]/g, '').trim() : typeof a === 'number' || typeof a === 'boolean' ? String(a) : ''))
    .filter(Boolean)
    .join(' ')
  if (!err) return text
  const out = new Error(text ? `${text} ${err.message}` : err.message)
  out.name = err.name
  out.stack = err.stack
  return out
}

// ───────────────────────── browser state ─────────────────────────

const STORAGE_KEY = 'diagnostico.errores'
const SEEN_KEY = 'diagnostico.visto'

let entries: ErrorEntry[] = load()
const listeners = new Set<() => void>()

function load(): ErrorEntry[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    const list = raw ? (JSON.parse(raw) as ErrorEntry[]) : []
    const now = Date.now()
    return Array.isArray(list) ? list.filter((e) => e && typeof e.message === 'string' && now - Date.parse(e.at) < MAX_AGE_MS).slice(-MAX_ENTRIES) : []
  } catch {
    return []
  }
}

/** The saved errors, the oldest first. */
export function errorEntries(): ErrorEntry[] {
  return entries
}

export function addEntry(entry: ErrorEntry) {
  entries = pushEntry(entries, entry)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  } catch {
    // No space or no localStorage: it stays in memory.
  }
  for (const l of listeners) l()
}

export function clearEntries() {
  entries = []
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // nothing to do
  }
  for (const l of listeners) l()
}

export function subscribeErrors(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Date (ISO) of the last report copied or downloaded: earlier errors have been seen. */
export function seenUntil(): string {
  try {
    return localStorage.getItem(SEEN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, new Date().toISOString())
  } catch {
    // nothing to do
  }
  for (const l of listeners) l()
}
