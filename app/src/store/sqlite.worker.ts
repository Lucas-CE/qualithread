// Worker with SQLite (WebAssembly) saving in the browser's private storage (OPFS), with the "opfs-sahpool" VFS: it
// needs no special server headers, but only one tab can have the files open at a time.
// It is created with { name: lang } so its messages come in the interface language.

import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { tr } from '../i18n.ts'

type Req =
  | { id: number; cmd: 'init' }
  | { id: number; cmd: 'list' }
  | { id: number; cmd: 'open'; name: string }
  | { id: number; cmd: 'all'; name: string; sql: string; params?: unknown[] }
  | { id: number; cmd: 'batch'; name: string; stmts: { sql: string; params?: unknown[] }[] }
  | { id: number; cmd: 'close'; name: string }
  | { id: number; cmd: 'delete'; name: string }
  | { id: number; cmd: 'export'; name: string }
  | { id: number; cmd: 'import'; name: string; bytes: Uint8Array }

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>
type Pool = Awaited<ReturnType<Sqlite3['installOpfsSAHPoolVfs']>>
type DB = InstanceType<Pool['OpfsSAHPoolDb']>

let pool: Pool | undefined
const open = new Map<string, DB>()

async function init(): Promise<{ version: string }> {
  if (pool) return { version: 'ok' }
  const sqlite3 = await sqlite3InitModule()
  pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'qda-proyectos', initialCapacity: 12 })
  return { version: sqlite3.version.libVersion }
}

function db(name: string): DB {
  const d = open.get(name)
  if (!d) throw new Error(tr(`Database not open: ${name}`, `Base no abierta: ${name}`))
  return d
}

async function handle(req: Req): Promise<unknown> {
  switch (req.cmd) {
    case 'init':
      return init()
    case 'list':
      return pool!.getFileNames().filter((f) => f.endsWith('.sqlite3'))
    case 'open': {
      if (open.has(req.name)) return true
      // Each database uses ~2 slots of the pool (file + journal). They are reserved before opening.
      await pool!.reserveMinimumCapacity(pool!.getFileCount() + 4)
      const d = new pool!.OpfsSAHPoolDb(req.name)
      d.exec('PRAGMA foreign_keys = ON')
      open.set(req.name, d)
      return true
    }
    case 'all':
      return db(req.name).exec({ sql: req.sql, bind: (req.params ?? []) as never, returnValue: 'resultRows', rowMode: 'object' })
    case 'batch': {
      const d = db(req.name)
      d.transaction((t) => {
        for (const s of req.stmts) t.exec({ sql: s.sql, bind: (s.params ?? []) as never })
      })
      return true
    }
    case 'close':
      open.get(req.name)?.close()
      open.delete(req.name)
      return true
    case 'delete':
      open.get(req.name)?.close()
      open.delete(req.name)
      return pool!.unlink(req.name)
    case 'export':
      return pool!.exportFile(req.name)
    case 'import':
      // Replaces the whole database (restore a backup). It must be closed.
      open.get(req.name)?.close()
      open.delete(req.name)
      return pool!.importDb(req.name, req.bytes)
  }
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const req = e.data
  try {
    const result = await handle(req)
    self.postMessage({ id: req.id, ok: true, result })
  } catch (err) {
    self.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
}
