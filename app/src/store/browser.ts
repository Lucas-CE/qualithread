// Storage in the browser: one SQLite database per project (in the worker) and, next to it, a copy of the
// original .qdpx file in the site's private storage (OPFS), from which PDF, audio, etc. are read.
// Nothing leaves the computer.

import { archiveFromBytes } from '../qdpx/import.ts'
import { lang, tr } from '../i18n.ts'
import { newProject, type Archive, type Project } from '../qdpx/model.ts'
import type { Db, Param, Row, Stmt } from './db.ts'
import { newId } from './commands.ts'
import { withNumbers } from './numbers.ts'
import { applyOps, type Command } from './ops.ts'
import { loadProject, readInfo, saveProject, type StoredProjectInfo } from './persist.ts'

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void }

let worker: Worker | undefined
let ready: Promise<unknown> | undefined
let seq = 0
const pending = new Map<number, Pending>()

function call<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!worker) {
    worker = new Worker(new URL('./sqlite.worker.ts', import.meta.url), { type: 'module', name: lang })
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.ok) p.resolve(e.data.result)
      else p.reject(new Error(e.data.error))
    }
  }
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
    worker!.postMessage({ id, cmd, ...args })
  })
}

export class StorageUnavailable extends Error {}

/** Starts SQLite. Fails if another tab already has the projects open. */
function init(): Promise<unknown> {
  if (!ready) {
    ready = call('init').catch((e: Error) => {
      ready = undefined
      const busy = /Access Handles|NoModificationAllowed|locked|in use/i.test(e.message)
      throw new StorageUnavailable(
        busy
          ? tr(
              'Your projects are already open in another tab. Close it (or go back to it) and reload this page.',
              'Los proyectos ya están abiertos en otra pestaña. Ciérrala (o vuelve a ella) y recarga esta página.',
            )
          : tr(`Could not open the browser storage: ${e.message}`, `No se pudo abrir el almacenamiento del navegador: ${e.message}`),
      )
    })
    // Asks the browser not to delete the data when space runs low.
    void navigator.storage?.persist?.()
  }
  return ready
}

const dbName = (id: string) => `/p-${id}.sqlite3`
const idOf = (name: string) => name.replace(/^\/p-/, '').replace(/\.sqlite3$/, '')

/** Databases of the projects open for editing: the list reads them, but never closes them. */
const inUse = new Set<string>()

class WorkerDb implements Db {
  private name: string
  constructor(name: string) {
    this.name = name
  }
  all(sql: string, params?: Param[]): Promise<Row[]> {
    return call<Row[]>('all', { name: this.name, sql, params })
  }
  async batch(stmts: Stmt[]): Promise<void> {
    await call('batch', { name: this.name, stmts })
  }
  async close(): Promise<void> {
    inUse.delete(this.name)
    await call('close', { name: this.name })
  }
}

async function openDb(id: string): Promise<WorkerDb> {
  await init()
  await call('open', { name: dbName(id) })
  return new WorkerDb(dbName(id))
}

// ── original files (OPFS, outside the SQLite pool) ──

async function filesDir(create: boolean): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return root.getDirectoryHandle('originales', { create })
}

async function saveOriginal(id: string, bytes: Uint8Array): Promise<void> {
  const dir = await filesDir(true)
  const fh = await dir.getFileHandle(`${id}.qdpx`, { create: true })
  const w = await fh.createWritable()
  await w.write(bytes as BlobPart)
  await w.close()
}

async function readOriginal(id: string): Promise<Uint8Array | undefined> {
  try {
    const dir = await filesDir(false)
    const file = await (await dir.getFileHandle(`${id}.qdpx`)).getFile()
    return new Uint8Array(await file.arrayBuffer())
  } catch {
    return undefined
  }
}

async function removeOriginal(id: string): Promise<void> {
  try {
    await (await navigator.storage.getDirectory()).getDirectoryHandle('respaldos').then((d) => d.removeEntry(id, { recursive: true }))
  } catch {
    // there were no backups
  }
  try {
    await (await filesDir(false)).removeEntry(`${id}.qdpx`)
  } catch {
    // there was no file
  }
  try {
    await (await navigator.storage.getDirectory()).getDirectoryHandle('archivos').then((d) => d.removeEntry(id, { recursive: true }))
  } catch {
    // there were no added files
  }
}

// ── files added in the app (e.g. the .docx of a new interview) ──

/** Prefix of the entries saved in the app, to tell them apart from those of the imported .qdpx. */
export const LOCAL_PREFIX = 'local/'

async function localDir(projectId: string, create: boolean): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  const all = await root.getDirectoryHandle('archivos', { create })
  return all.getDirectoryHandle(projectId, { create })
}

/** Project archive: what came in the imported .qdpx plus what was added in the app. */
class ProjectArchive implements Archive {
  private base: Archive
  private projectId: string
  private names: Set<string>
  constructor(base: Archive, projectId: string, names: Set<string>) {
    this.base = base
    this.projectId = projectId
    this.names = names
  }
  has(entry: string): boolean {
    return entry.startsWith(LOCAL_PREFIX) ? this.names.has(entry.slice(LOCAL_PREFIX.length)) : this.base.has(entry)
  }
  async read(entry: string): Promise<Uint8Array> {
    if (!entry.startsWith(LOCAL_PREFIX)) return this.base.read(entry)
    const dir = await localDir(this.projectId, false)
    const file = await (await dir.getFileHandle(entry.slice(LOCAL_PREFIX.length))).getFile()
    return new Uint8Array(await file.arrayBuffer())
  }
  /** Saves a file and returns its entry (for FileRef.zipEntry). */
  async store(name: string, bytes: Uint8Array): Promise<string> {
    const dir = await localDir(this.projectId, true)
    const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
    await w.write(bytes as BlobPart)
    await w.close()
    this.names.add(name)
    return LOCAL_PREFIX + name
  }
}

async function projectArchive(projectId: string, base: Archive): Promise<ProjectArchive> {
  const names = new Set<string>()
  try {
    const dir = await localDir(projectId, false)
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.add(name)
  } catch {
    // nothing has been added yet
  }
  return new ProjectArchive(base, projectId, names)
}

// ── API for the interface ──

export interface OpenProject {
  id: string
  db: Db
  project: Project
  archive: Archive
  /** Saves a file next to the project and returns its entry in `archive`. */
  storeFile: (name: string, bytes: Uint8Array) => Promise<string>
}

async function opened(id: string, db: Db, project: Project, base: Archive): Promise<OpenProject> {
  inUse.add(dbName(id))
  const archive = await projectArchive(id, base)
  return { id, db, project: withNumbers(project).project, archive, storeFile: (name, bytes) => archive.store(name, bytes) }
}

/**
 * Listing opens and closes every database for a moment, and opening a project uses one of them: they take turns, or
 * the list would close the database of the project being opened (it happens when the page reloads inside a project).
 */
let turn: Promise<unknown> = Promise.resolve()
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const mine = turn.then(work)
  turn = mine.catch(() => undefined)
  return mine
}

export const listProjects = (): Promise<StoredProjectInfo[]> => inTurn(readProjects)

async function readProjects(): Promise<StoredProjectInfo[]> {
  await init()
  const names = await call<string[]>('list')
  const out: StoredProjectInfo[] = []
  for (const name of names) {
    const id = idOf(name)
    try {
      const db = await openDb(id)
      const info = await readInfo(db)
      if (!inUse.has(name)) await db.close()
      if (info) out.push({ ...info, id })
    } catch (e) {
      console.warn(tr('Could not read', 'No se pudo leer'), name, e)
    }
  }
  return out.sort((a, b) => (b.lastChange ?? b.importedAt ?? '').localeCompare(a.lastChange ?? a.importedAt ?? ''))
}

/** Saves a project that was just imported. Returns the project already open for editing. */
export async function storeImported(project: Project, archive: Archive, originalBytes: Uint8Array): Promise<OpenProject> {
  const id = newId()
  const db = await openDb(id)
  try {
    await saveProject(db, project, id)
    await saveOriginal(id, originalBytes)
  } catch (e) {
    await call('delete', { name: dbName(id) }).catch(() => undefined)
    await removeOriginal(id)
    throw e
  }
  return opened(id, db, project, archive)
}

/** Creates an empty project and leaves it open. */
/** first: what the new project already brings (its research question) */
export async function createProject(name: string, first?: Command | null): Promise<OpenProject> {
  const id = newId()
  const project = applyOps(newProject(name), first?.do ?? [])
  const db = await openDb(id)
  try {
    await saveProject(db, project, id)
  } catch (e) {
    await call('delete', { name: dbName(id) }).catch(() => undefined)
    throw e
  }
  return opened(id, db, project, await archiveFromBytes(undefined))
}

export const openProject = (id: string): Promise<OpenProject> => inTurn(() => readProject(id))

async function readProject(id: string): Promise<OpenProject> {
  const db = await openDb(id)
  const { project } = await loadProject(db)
  return opened(id, db, project, await archiveFromBytes(await readOriginal(id)))
}

export async function deleteProject(id: string): Promise<void> {
  await init()
  inUse.delete(dbName(id))
  await call('delete', { name: dbName(id) })
  await removeOriginal(id)
}

/** Copy of the database (.sqlite3 file) for backup. */
export async function exportDatabase(id: string): Promise<Uint8Array> {
  await init()
  return call<Uint8Array>('export', { name: dbName(id) })
}

// ── automatic backups (OPFS: respaldos/<project>/<date>.sqlite3) ──

/** How many backups are kept per project (the oldest ones are deleted). */
export const KEEP_BACKUPS = 12

export interface BackupInfo {
  name: string
  at: Date
  bytes: number
}

async function backupDir(id: string, create: boolean): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  const all = await root.getDirectoryHandle('respaldos', { create })
  return all.getDirectoryHandle(id, { create })
}

// The name is the ISO date without odd characters: it sorts correctly as text.
const backupName = (d: Date) => `${d.toISOString().replace(/[:.]/g, '-')}.sqlite3`
const backupDate = (name: string) => new Date(name.replace(/\.sqlite3$/, '').replace(/^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, '$1:$2:$3.$4Z'))

export async function listBackups(id: string): Promise<BackupInfo[]> {
  let dir: FileSystemDirectoryHandle
  try {
    dir = await backupDir(id, false)
  } catch {
    return []
  }
  const out: BackupInfo[] = []
  for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemFileHandle]> }).entries()) {
    if (!name.endsWith('.sqlite3')) continue
    out.push({ name, at: backupDate(name), bytes: (await h.getFile()).size })
  }
  return out.sort((a, b) => b.name.localeCompare(a.name))
}

/** Saves a copy of the project's database and deletes the oldest ones. */
export async function backupProject(id: string): Promise<BackupInfo> {
  const bytes = await exportDatabase(id)
  const dir = await backupDir(id, true)
  const at = new Date()
  const name = backupName(at)
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable()
  await w.write(bytes as BlobPart)
  await w.close()
  const all = await listBackups(id)
  for (const old of all.slice(KEEP_BACKUPS)) await dir.removeEntry(old.name).catch(() => undefined)
  return { name, at, bytes: bytes.length }
}

/**
 * Takes the project back to the state of a backup. It first saves a copy of the current state, so restoring
 * can also be undone (by restoring that copy). Returns the project, open again.
 */
export async function restoreBackup(id: string, name: string): Promise<OpenProject> {
  const dir = await backupDir(id, false)
  const bytes = new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer())
  await backupProject(id)
  await call('import', { name: dbName(id), bytes })
  return openProject(id)
}
