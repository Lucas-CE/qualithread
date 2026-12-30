// Client of the vector worker: a single one for the whole app, with the vectors already computed kept in the
// browser (IndexedDB) so they are not computed again when the project is reopened.

import { detectDevice, EMBED_CPU, EMBED_FILES, EMBED_MODEL, type EmbedDtype, type EmbedRuntime, type FromEmbedder, type ToEmbedder } from './models.ts'

export type EmbedProgress = { phase: 'download'; loaded: number; total: number } | { phase: 'vectors'; done: number; total: number }

const BATCH = 16
const memory = new Map<string, Float32Array>()
let worker: Worker | null = null
let nextId = 1
const waiting = new Map<number, { resolve: (v: Float32Array[]) => void; reject: (e: Error) => void }>()
const downloadListeners = new Set<(loaded: number, total: number) => void>()

function getWorker(): Worker {
  if (worker) return worker
  worker = new Worker(new URL('./embed.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<FromEmbedder>) => {
    const m = e.data
    if (m.type === 'download') for (const f of downloadListeners) f(m.loaded, m.total)
    else if (m.type === 'vectors') {
      const out: Float32Array[] = []
      for (let i = 0; i < m.data.length / m.dim; i++) out.push(m.data.slice(i * m.dim, (i + 1) * m.dim))
      waiting.get(m.id)?.resolve(out)
      waiting.delete(m.id)
    } else if (m.type === 'error') {
      waiting.get(m.id)?.reject(new Error(m.message))
      waiting.delete(m.id)
    }
  }
  return worker
}

// ── where it runs: with a graphics card (WebGPU) it is tens of times faster than on the processor ──
let runtimeP: Promise<EmbedRuntime> | null = null
function runtime(): Promise<EmbedRuntime> {
  runtimeP ??= (async () => {
    // for measuring: localStorage['ia-embed'] = 'webgpu:fp16' | 'wasm:q8' …
    const forced = localStorage.getItem('ia-embed')?.split(':')
    if (forced?.length === 2 && forced[1] in EMBED_FILES) return { device: forced[0] === 'webgpu' ? 'webgpu' : 'wasm', dtype: forced[1] as EmbedDtype }
    const d = await detectDevice()
    return d.device === 'webgpu' ? { device: 'webgpu', dtype: d.f16 ? 'fp16' : 'fp32' } : EMBED_CPU
  })()
  return runtimeP
}

/** Internal message: whoever was waiting asks again. */
const RESTART = 'restart'

/** If the graphics card fails, we go on with the processor (separate vectors: they are not mixed). */
function fallBackToCpu() {
  worker?.terminate()
  worker = null
  for (const w of waiting.values()) w.reject(new Error(RESTART))
  waiting.clear()
  memory.clear()
  runtimeP = Promise.resolve(EMBED_CPU)
}

async function ask(texts: string[]): Promise<Float32Array[]> {
  const rt = await runtime()
  const id = nextId++
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    const msg: ToEmbedder = { type: 'embed', id, texts, runtime: rt }
    getWorker().postMessage(msg)
  })
}

// ── cache in IndexedDB: key = model + text ──
const DB = 'vectores-ia'
const STORE = 'v'
let dbp: Promise<IDBDatabase | null> | null = null
function openDb(): Promise<IDBDatabase | null> {
  dbp ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => r.result.createObjectStore(STORE)
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbp
}
const key = (rt: EmbedRuntime, text: string) => `${EMBED_MODEL.repo}|${rt.dtype}|${text}`

async function readCache(texts: string[]): Promise<void> {
  const rt = await runtime()
  const db = await openDb()
  const missing = texts.filter((t) => !memory.has(t))
  if (!db || !missing.length) return
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readonly')
    const st = tx.objectStore(STORE)
    for (const t of missing) {
      const r = st.get(key(rt, t))
      r.onsuccess = () => {
        if (r.result instanceof Float32Array) memory.set(t, r.result)
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => resolve()
  })
}

async function writeCache(entries: [string, Float32Array][]): Promise<void> {
  const rt = await runtime()
  const db = await openDb()
  if (!db || !entries.length) return
  const tx = db.transaction(STORE, 'readwrite')
  for (const [t, v] of entries) tx.objectStore(STORE).put(v, key(rt, t))
}

/** Normalized vectors of these texts (the ones already computed come from the cache). */
export async function embedTexts(texts: string[], progress?: (p: EmbedProgress) => void): Promise<Float32Array[]> {
  await readCache(texts)
  const todo = [...new Set(texts.filter((t) => !memory.has(t)))]
  const listener = (loaded: number, total: number) => progress?.({ phase: 'download', loaded, total })
  downloadListeners.add(listener)
  try {
    for (let i = 0; i < todo.length; i += BATCH) {
      progress?.({ phase: 'vectors', done: i, total: todo.length })
      const batch = todo.slice(i, i + BATCH)
      let vecs: Float32Array[]
      try {
        vecs = await ask(batch)
      } catch (err) {
        // another call moved to the processor while this one was waiting: it is repeated there
        if ((err as Error).message !== RESTART) {
          if ((await runtime()).device !== 'webgpu') throw err
          fallBackToCpu()
        }
        downloadListeners.delete(listener)
        return embedTexts(texts, progress)
      }
      const fresh: [string, Float32Array][] = batch.map((t, j) => [t, vecs[j]])
      for (const [t, v] of fresh) memory.set(t, v)
      void writeCache(fresh)
    }
  } finally {
    downloadListeners.delete(listener)
  }
  return texts.map((t) => memory.get(t)!)
}

/** Is the model already in this browser? (transformers.js keeps its files in Cache Storage) */
async function modelCached(): Promise<boolean> {
  try {
    const file = EMBED_FILES[(await runtime()).dtype].file
    const cache = await caches.open('transformers-cache')
    return (await cache.keys()).some((r) => r.url.includes(EMBED_MODEL.repo) && r.url.endsWith(`/${file}`))
  } catch {
    return false
  }
}

let preloaded = false
/**
 * Gets the AI ready without asking the user for anything: the first time a project is opened in this browser it
 * downloads the model in the background and, if there is a graphics card, reads the coded quotes right away (in a
 * large thesis, one minute), so that the first suggestion is immediate. Without a graphics card that reading would
 * take half an hour of processor time: it is left for when it is used. Silent: if it fails (no connection), it is
 * tried again on use. It does not run in automated browsers (tests) or with "data saver" on.
 */
export async function preloadEmbedModel(quoteTexts: () => string[] = () => []): Promise<void> {
  if (preloaded) return
  preloaded = true
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } }
  if (nav.webdriver || nav.connection?.saveData) return
  try {
    if (!(await modelCached())) await embedTexts(['preload'])
    if ((await runtime()).device === 'webgpu') await embedTexts(quoteTexts())
  } catch {
    // tried again on use
  }
}

/** "1" if the user turned off code suggestions on this computer (on by default). */
export const SUGGEST_OFF = 'ia-sugerencias-apagadas'
