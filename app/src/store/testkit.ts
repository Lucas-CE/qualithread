// Helpers shared by the data layer tests (not used in the app).

import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { tr } from '../i18n.ts'
import { importRefiQda } from '../qdpx/import.ts'
import type { Project } from '../qdpx/model.ts'
import type { Db, Param, Row, Stmt } from './db.ts'
import { applyOps, opsToSql, type Command } from './ops.ts'

/** Db implementation with the SQLite that comes with Node (tests only). */
export function nodeDb(): Db {
  const d = new DatabaseSync(':memory:')
  d.exec('PRAGMA foreign_keys = ON')
  const norm = (ps?: Param[]) => (ps ?? []) as (string | number | null | Uint8Array)[]
  return {
    async all(sql: string, params?: Param[]) {
      return d.prepare(sql).all(...norm(params)) as Row[]
    },
    async batch(stmts: Stmt[]) {
      d.exec('BEGIN')
      try {
        for (const s of stmts) d.prepare(s.sql).run(...norm(s.params))
        d.exec('COMMIT')
      } catch (e) {
        d.exec('ROLLBACK')
        throw e
      }
    },
    async close() {
      d.close()
    },
  }
}

export const FIXTURES = join(import.meta.dirname, '../../test-fixtures')
export const EXTERNAL = join(import.meta.dirname, '../../../fixtures-externos')
const SPEC = join(import.meta.dirname, '../../../refi-qda')

/** Same check with Python's lxml, for computers without xmllint (Windows). -I: the file comes from outside. */
const LXML = `import sys
from lxml import etree
schema = etree.XMLSchema(etree.parse(sys.argv[1]))
if not schema.validate(etree.parse(sys.argv[2])): sys.exit(str(schema.error_log))`

const works = (command: string, args: string[]) => {
  try {
    execFileSync(command, args, { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const validator = works('xmllint', ['--version'])
  ? (xsd: string, file: string) => ['xmllint', '--noout', '--schema', xsd, file]
  : works('python', ['-I', '-c', 'import lxml.etree'])
    ? (xsd: string, file: string) => ['python', '-I', '-c', LXML, xsd, file]
    : undefined

export const hasXsdValidator = validator !== undefined

/** Validates against the official XSD. Returns the errors (empty if valid). */
export function validateXsd(xml: string, xsd: 'Project.xsd' | 'Codebook.xsd'): string {
  const file = join(mkdtempSync(join(tmpdir(), 'qdpx-')), 'doc.xml')
  writeFileSync(file, xml)
  const [command, ...args] = validator!(join(SPEC, xsd), file)
  try {
    execFileSync(command, args, { stdio: 'pipe' })
    return ''
  } catch (e) {
    return String((e as { stderr?: Buffer }).stderr ?? e)
  }
}

export async function imported(path: string): Promise<Project> {
  return (await importRefiQda({ fileName: path.split('/').pop()!, data: readFileSync(path) })).project
}

/** Comparable view of the project: without key order or the report. */
export function snapshot(p: Project) {
  const sortRec = <T>(r: Record<string, T>, f: (v: T) => unknown = (v) => v) =>
    Object.fromEntries(
      Object.keys(r)
        .sort()
        .map((k) => [k, f(r[k])]),
    )
  const sorted = (a: string[]) => [...a].sort()
  return {
    name: p.name,
    users: sortRec(p.users),
    codes: sortRec(p.codes, (c) => ({ ...c, childIds: sorted(c.childIds), noteIds: sorted(c.noteIds) })),
    rootCodeIds: sorted(p.rootCodeIds),
    sources: sortRec(p.sources, (s) => ({ ...s, selectionIds: sorted(s.selectionIds), noteIds: sorted(s.noteIds) })),
    sourceOrder: p.sourceOrder,
    selections: sortRec(p.selections, (q) => ({ ...q, codingIds: sorted(q.codingIds), noteIds: sorted(q.noteIds) })),
    codings: sortRec(p.codings),
    notes: sortRec(p.notes, (n) => ({ ...n, targetIds: sorted(n.targetIds) })),
    projectNoteIds: sorted(p.projectNoteIds),
    sets: sortRec(p.sets),
    links: sortRec(p.links, (l) => ({ ...l, noteIds: sorted(l.noteIds) })),
    variables: sortRec(p.variables),
    cases: sortRec(p.cases),
    graphs: sortRec(p.graphs),
  }
}

/** Applies a command in memory and in the database, as the app does. */
export async function run(db: Db, p: Project, cmd: Command | null): Promise<Project> {
  if (!cmd) throw new Error('null command')
  await db.batch(opsToSql(cmd.do, cmd.label))
  return applyOps(p, cmd.do)
}
export async function undo(db: Db, p: Project, cmd: Command): Promise<Project> {
  await db.batch(opsToSql(cmd.undo, tr(`Undo: ${cmd.label}`, `Deshacer: ${cmd.label}`)))
  return applyOps(p, cmd.undo)
}

