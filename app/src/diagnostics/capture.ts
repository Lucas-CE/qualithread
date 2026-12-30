// Error capture in the browser (installed in main.tsx, before the first render) and data about the computer for the
// report. Everything stays on this computer: nothing is ever sent automatically.

import type { ErrorInfo } from 'react'
import { tr } from '../i18n.ts'
import type { Project } from '../qdpx/model.ts'
import { addEntry, consoleArgs, toEntry, type ErrorKind } from './errorLog.ts'
import type { Environment } from './report.ts'
import { projectSecrets } from './scrub.ts'

/** Id of this page load. */
export const LOAD_ID = Math.random().toString(36).slice(2, 8)

// Where the person is (only the name of the tab) and the open project (to remove its contents from the errors).
let context: { screen: string; project?: Project } = { screen: tr('Home', 'Inicio') }

export function setReportContext(ctx: { screen: string; project?: Project }) {
  context = ctx
}

export function reportContext() {
  return context
}

/** The original console.error (to write to the console without recording it again). */
const rawConsoleError: typeof console.error = console.error.bind(console)
let busy = false

/** Records something thrown, already clean. Never throws. */
export function captureError(thrown: unknown, kind: ErrorKind, componentStack?: string) {
  if (busy) return
  busy = true
  try {
    addEntry(
      toEntry(thrown, kind, {
        origin: location.origin,
        secrets: context.project ? projectSecrets(context.project) : undefined,
        where: context.screen,
        load: LOAD_ID,
        componentStack,
      }),
    )
  } catch (e) {
    rawConsoleError('The error could not be recorded', e)
  } finally {
    busy = false
  }
}

/** Errors the app already shows on screen (error boxes, "Couldn't save"). */
const SHOWN = '.error-box, .error-text, .save.bad'

let installed = false

export function installErrorCapture() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', (ev) => captureError(ev.error ?? ev.message, 'error'))
  window.addEventListener('unhandledrejection', (ev) => captureError(ev.reason, 'promesa'))

  console.error = (...args: unknown[]) => {
    rawConsoleError(...args)
    captureError(consoleArgs(args), 'consola')
  }

  // What appears in an error box is noted once per distinct text.
  const seen = new WeakMap<Element, string>()
  const note = (el: Element) => {
    const text = el.textContent?.trim()
    if (!text || seen.get(el) === text) return
    seen.set(el, text)
    captureError(text, 'aviso')
  }
  const start = () =>
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'characterData') {
          const el = m.target.parentElement?.closest(SHOWN)
          if (el) note(el)
          continue
        }
        for (const node of m.addedNodes) {
          if (!(node instanceof Element)) {
            const el = node.parentElement?.closest(SHOWN)
            if (el) note(el)
            continue
          }
          const box = node.closest(SHOWN)
          if (box) note(box)
          for (const el of node.querySelectorAll(SHOWN)) note(el)
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  if (document.body) start()
  else document.addEventListener('DOMContentLoaded', start, { once: true })
}

/** createRoot options: rendering errors (whether the error screen catches them or not) are recorded. */
export const rootErrorOptions = {
  onCaughtError: (error: unknown, info: ErrorInfo) => {
    rawConsoleError(error, info.componentStack)
    captureError(error, 'pantalla', info.componentStack ?? undefined)
  },
  onUncaughtError: (error: unknown, info: ErrorInfo) => {
    rawConsoleError(error, info.componentStack)
    captureError(error, 'pantalla', info.componentStack ?? undefined)
  },
}

/** Data about the computer and the browser for the report. */
export async function collectEnvironment(): Promise<Environment> {
  const nav = navigator as Navigator & {
    userAgentData?: { getHighEntropyValues: (hints: string[]) => Promise<{ platformVersion?: string; fullVersionList?: { brand: string; version: string }[] }> }
    deviceMemory?: number
    gpu?: { requestAdapter: () => Promise<unknown> }
  }
  const timeout = <T>(p: Promise<T>, ms = 1500) => Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))])
  const [hints, persisted, estimate, opfs, adapter] = await Promise.all([
    timeout(nav.userAgentData?.getHighEntropyValues(['platformVersion', 'fullVersionList']) ?? Promise.resolve(undefined)).catch(() => undefined),
    timeout(navigator.storage?.persisted?.() ?? Promise.resolve(undefined)).catch(() => undefined),
    timeout(navigator.storage?.estimate?.() ?? Promise.resolve(undefined)).catch(() => undefined),
    timeout(
      navigator.storage?.getDirectory
        ? navigator.storage.getDirectory().then(
            () => true,
            () => false,
          )
        : Promise.resolve(false),
    ).catch(() => false),
    nav.gpu ? timeout(nav.gpu.requestAdapter()).catch(() => null) : Promise.resolve(undefined),
  ])
  const brand = hints?.fullVersionList?.find((b) => /Chrome|Chromium|Edge/.test(b.brand))
  return {
    version: __APP_VERSION__,
    buildDate: __BUILD_DATE__,
    now: new Date(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    userAgent: navigator.userAgent,
    platformVersion: hints?.platformVersion,
    browserVersion: brand?.version,
    screen: { width: screen.width, height: screen.height, dpr: Math.round(devicePixelRatio * 100) / 100 },
    viewport: { width: innerWidth, height: innerHeight },
    language: navigator.languages?.join(', ') || navigator.language,
    standalone: matchMedia('(display-mode: standalone)').matches,
    online: navigator.onLine,
    persisted: persisted ?? undefined,
    usage: estimate?.usage,
    quota: estimate?.quota,
    opfs: opfs ?? undefined,
    webgpu: !nav.gpu ? 'no' : adapter ? 'sí' : 'sin adaptador',
    cores: navigator.hardwareConcurrency || undefined,
    memory: nav.deviceMemory,
  }
}
