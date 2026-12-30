// Editing operations. Each change the person makes is a "command" with two lists of operations: the ones that do it
// and the ones that undo it. Operations are always "put" (insert or replace a whole entity) or "remove", so the
// inverse of any change is trivial to compute.
// The same operation is applied in memory (for the interface) and in SQL (to save).
// The commands (what the person does) are in commands.ts.

import type { Code, Coding, Graph, GroupSet, Link, Note, Project, Selection, Source, User, Variable } from '../qdpx/model.ts'
import type { Stmt } from './db.ts'
import { codeRow, codingRow, documentRow, insertSql, json, quotationRow, memoRow } from './rows.ts'

export type Op =
  | { op: 'putQuotation'; q: Selection }
  | { op: 'delQuotation'; id: string }
  | { op: 'putCoding'; c: Coding }
  | { op: 'delCoding'; id: string }
  | { op: 'putCode'; code: Code }
  | { op: 'delCode'; id: string }
  | { op: 'putNote'; note: Note }
  | { op: 'delNote'; id: string }
  | { op: 'putMemoLink'; noteId: string; targetId: string }
  | { op: 'delMemoLink'; noteId: string; targetId: string }
  /** order: full order of documents to restore (when undoing a deletion); if missing, it goes at the end */
  | { op: 'putSource'; s: Source; order?: string[] }
  | { op: 'delSource'; id: string }
  | { op: 'putProject'; name: string; description?: string }
  | { op: 'putSet'; g: GroupSet }
  | { op: 'delSet'; id: string }
  | { op: 'putVariable'; v: Variable }
  | { op: 'delVariable'; id: string }
  | { op: 'putLink'; l: Link }
  | { op: 'delLink'; id: string }
  | { op: 'putGraph'; g: Graph }
  | { op: 'delGraph'; id: string }
  /** users (coders): when bringing in another coder's work */
  | { op: 'putUser'; u: User }
  | { op: 'delUser'; id: string }
  /** change only the author of something (when renaming or removing a coder), without rewriting the rest */
  | { op: 'setAuthor'; kind: AuthoredKind; id: string; by?: string }

/** What has an author (createdBy): quotes, codings, memos and documents. */
export type AuthoredKind = 'quotation' | 'coding' | 'memo' | 'document'
const AUTHORED: Record<AuthoredKind, { col: 'selections' | 'codings' | 'notes' | 'sources'; table: string }> = {
  quotation: { col: 'selections', table: 'quotation' },
  coding: { col: 'codings', table: 'coding' },
  memo: { col: 'notes', table: 'memo' },
  document: { col: 'sources', table: 'document' },
}

export interface Command {
  label: string
  do: Op[]
  undo: Op[]
}

/** Target of the project's memos in memo_link. */
export const PROJECT = '__project__'

// ───────────────────────── apply in memory (without mutating the previous project) ─────────────────────────

/**
 * Returns a new project with the operations applied. It copies only the collections and entities that change, so
 * React detects the change without cloning the whole project.
 */
export function applyOps(p: Project, ops: Op[]): Project {
  const next: Project = { ...p }
  const copied = new Set<string>()
  const col = <K extends 'selections' | 'codings' | 'codes' | 'notes' | 'sources' | 'sets' | 'variables' | 'links' | 'graphs'>(k: K): Project[K] => {
    if (!copied.has(k)) {
      next[k] = { ...next[k] } as Project[K]
      copied.add(k)
    }
    return next[k]
  }
  const touch = <T extends object>(k: 'selections' | 'codes' | 'notes' | 'sources', id: string): T | undefined => {
    const c = col(k) as Record<string, T>
    if (!c[id]) return undefined
    const key = `${k}:${id}`
    if (!copied.has(key)) {
      c[id] = { ...c[id] }
      copied.add(key)
    }
    return c[id]
  }

  for (const o of ops) {
    switch (o.op) {
      case 'putQuotation': {
        const existed = !!next.selections[o.q.id]
        col('selections')[o.q.id] = { ...o.q }
        copied.add(`selections:${o.q.id}`)
        if (!existed) {
          const src = touch<Project['sources'][string]>('sources', o.q.sourceId)
          if (src && !src.selectionIds.includes(o.q.id)) src.selectionIds = [...src.selectionIds, o.q.id]
        }
        break
      }
      case 'delQuotation': {
        const q = next.selections[o.id]
        if (!q) break
        delete col('selections')[o.id]
        const src = touch<Project['sources'][string]>('sources', q.sourceId)
        if (src) src.selectionIds = src.selectionIds.filter((id) => id !== o.id)
        break
      }
      case 'putCoding': {
        col('codings')[o.c.id] = { ...o.c }
        const q = touch<Selection>('selections', o.c.selectionId)
        if (q && !q.codingIds.includes(o.c.id)) q.codingIds = [...q.codingIds, o.c.id]
        break
      }
      case 'delCoding': {
        const c = next.codings[o.id]
        if (!c) break
        delete col('codings')[o.id]
        const q = touch<Selection>('selections', c.selectionId)
        if (q) q.codingIds = q.codingIds.filter((id) => id !== o.id)
        break
      }
      case 'putCode': {
        const prev = next.codes[o.code.id]
        col('codes')[o.code.id] = { ...o.code }
        copied.add(`codes:${o.code.id}`)
        if (prev?.parentId !== o.code.parentId || !prev) {
          if (prev) detachCode(next, touch, prev)
          if (o.code.parentId) {
            const parent = touch<Code>('codes', o.code.parentId)
            if (parent && !parent.childIds.includes(o.code.id)) parent.childIds = [...parent.childIds, o.code.id]
          } else if (!next.rootCodeIds.includes(o.code.id)) {
            next.rootCodeIds = [...next.rootCodeIds, o.code.id]
          }
        }
        break
      }
      case 'delCode': {
        const c = next.codes[o.id]
        if (!c) break
        detachCode(next, touch, c)
        delete col('codes')[o.id]
        break
      }
      case 'putSource': {
        col('sources')[o.s.id] = { ...o.s }
        copied.add(`sources:${o.s.id}`)
        if (o.order) {
          const present = new Set([...next.sourceOrder, o.s.id])
          const ordered = o.order.filter((id) => present.has(id))
          next.sourceOrder = [...ordered, ...next.sourceOrder.filter((id) => !ordered.includes(id))]
        } else if (!next.sourceOrder.includes(o.s.id)) next.sourceOrder = [...next.sourceOrder, o.s.id]
        break
      }
      case 'delSource': {
        if (!next.sources[o.id]) break
        delete col('sources')[o.id]
        next.sourceOrder = next.sourceOrder.filter((id) => id !== o.id)
        break
      }
      case 'putNote': {
        col('notes')[o.note.id] = { ...o.note }
        copied.add(`notes:${o.note.id}`)
        break
      }
      case 'delNote': {
        delete col('notes')[o.id]
        break
      }
      case 'putProject':
        next.name = o.name
        next.description = o.description
        break
      case 'putSet':
        col('sets')[o.g.id] = { ...o.g }
        break
      case 'delSet':
        delete col('sets')[o.id]
        break
      case 'putVariable':
        col('variables')[o.v.id] = { ...o.v }
        break
      case 'delVariable':
        delete col('variables')[o.id]
        break
      case 'putLink': {
        const prev = next.links[o.l.id]
        // Linked memos travel with memo_link, not with the link.
        col('links')[o.l.id] = { ...o.l, noteIds: prev?.noteIds ?? o.l.noteIds }
        break
      }
      case 'delLink':
        delete col('links')[o.id]
        break
      case 'putGraph':
        col('graphs')[o.g.id] = o.g
        break
      case 'delGraph':
        delete col('graphs')[o.id]
        break
      case 'putUser':
        next.users = { ...next.users, [o.u.id]: { ...o.u } }
        break
      case 'delUser': {
        const users = { ...next.users }
        delete users[o.id]
        next.users = users
        break
      }
      case 'setAuthor': {
        const k = AUTHORED[o.kind].col
        const c = col(k) as Record<string, { createdBy?: string }>
        if (!c[o.id]) break
        c[o.id] = { ...c[o.id], createdBy: o.by }
        copied.add(`${k}:${o.id}`)
        break
      }
      case 'putMemoLink':
      case 'delMemoLink': {
        const add = o.op === 'putMemoLink'
        // Project memos go in projectNoteIds, not in targetIds (same as the importer).
        if (o.targetId === PROJECT) {
          next.projectNoteIds = add ? uniq([...next.projectNoteIds, o.noteId]) : next.projectNoteIds.filter((n) => n !== o.noteId)
          break
        }
        const note = touch<Note>('notes', o.noteId)
        if (note) note.targetIds = add ? uniq([...note.targetIds, o.targetId]) : note.targetIds.filter((t) => t !== o.targetId)
        for (const k of ['codes', 'selections', 'sources'] as const) {
          const t = touch<{ noteIds: string[] }>(k, o.targetId)
          if (t) {
            t.noteIds = add ? uniq([...t.noteIds, o.noteId]) : t.noteIds.filter((n) => n !== o.noteId)
            break
          }
        }
        break
      }
    }
  }
  return next
}

function detachCode(
  next: Project,
  touch: <T extends object>(k: 'codes', id: string) => T | undefined,
  c: Code,
) {
  if (c.parentId) {
    const parent = touch<Code>('codes', c.parentId)
    if (parent) parent.childIds = parent.childIds.filter((id) => id !== c.id)
  } else {
    next.rootCodeIds = next.rootCodeIds.filter((id) => id !== c.id)
  }
}

export function uniq<T>(a: T[]): T[] {
  return [...new Set(a)]
}

// ───────────────────────── translate to SQL ─────────────────────────

/**
 * Translates operations to SQL. New rows go at the end (sort = current time); when updating, the existing order
 * is kept. `textOf` gives the document's text, to save the copy of the quoted text (used to verify the
 * export).
 */
export function opsToSql(ops: Op[], label: string, textOf?: (sourceId: string) => string | undefined): Stmt[] {
  const out: Stmt[] = []
  const sort = Date.now()
  for (const o of ops) {
    switch (o.op) {
      case 'putQuotation':
        {
          const a = o.q.anchor
          const text = a.kind === 'text' ? textOf?.(o.q.sourceId)?.slice(a.start, a.end) : undefined
          out.push(insertSql('quotation', quotationRow(o.q, sort, text), true))
        }
        break
      case 'delQuotation':
        out.push({ sql: 'DELETE FROM quotation WHERE id = ?', params: [o.id] })
        break
      case 'putCoding':
        out.push(insertSql('coding', codingRow(o.c), true))
        break
      case 'delCoding':
        out.push({ sql: 'DELETE FROM coding WHERE id = ?', params: [o.id] })
        break
      case 'putCode':
        out.push(insertSql('code', codeRow(o.code, sort), true))
        break
      case 'delCode':
        out.push({ sql: 'DELETE FROM code WHERE id = ?', params: [o.id] })
        break
      case 'putNote':
        out.push(insertSql('memo', memoRow(o.note, sort), true))
        break
      case 'delNote':
        out.push({ sql: 'DELETE FROM memo WHERE id = ?', params: [o.id] })
        break
      case 'putMemoLink':
        out.push({ sql: 'INSERT OR IGNORE INTO memo_link (memo_id, target_id) VALUES (?, ?)', params: [o.noteId, o.targetId] })
        break
      case 'delMemoLink':
        out.push({ sql: 'DELETE FROM memo_link WHERE memo_id = ? AND target_id = ?', params: [o.noteId, o.targetId] })
        break
      case 'putSource':
        out.push(insertSql('document', documentRow(o.s, sort), true))
        // Transcripts the document no longer has (e.g. when undoing "load transcript") are deleted.
        out.push({
          sql: `DELETE FROM transcript WHERE document_id = ?${o.s.transcripts.length ? ` AND id NOT IN (${o.s.transcripts.map(() => '?').join(', ')})` : ''}`,
          params: [o.s.id, ...o.s.transcripts.map((t) => t.id)],
        })
        for (const t of o.s.transcripts) {
          out.push(insertSql('transcript', { id: t.id, document_id: o.s.id, name: t.name, plain_text: t.text, sync_json: json(t.syncPoints) }, true))
        }
        // Restore the document's place in the list (those that no longer exist are not updated: no harm done).
        o.order?.forEach((id, i) => out.push({ sql: 'UPDATE document SET sort = ? WHERE id = ?', params: [i, id] }))
        break
      case 'putProject':
        out.push({ sql: 'UPDATE project SET name = ?, description = ?', params: [o.name, o.description ?? null] })
        break
      case 'putSet':
        out.push(
          insertSql(
            'entity_group',
            { id: o.g.id, name: o.g.name, description: o.g.description, members_json: json({ codeIds: o.g.codeIds, sourceIds: o.g.sourceIds, noteIds: o.g.noteIds }) },
            true,
          ),
        )
        break
      case 'delSet':
        out.push({ sql: 'DELETE FROM entity_group WHERE id = ?', params: [o.id] })
        break
      case 'putVariable':
        out.push(insertSql('variable', { id: o.v.id, name: o.v.name, type: o.v.type, description: o.v.description }, true))
        break
      case 'delVariable':
        out.push({ sql: 'DELETE FROM variable WHERE id = ?', params: [o.id] })
        break
      case 'putLink':
        out.push(insertSql('link', { id: o.l.id, name: o.l.name, direction: o.l.direction, origin_id: o.l.originId, target_id: o.l.targetId, color: o.l.color }, true))
        break
      case 'delLink':
        out.push({ sql: 'DELETE FROM link WHERE id = ?', params: [o.id] })
        break
      case 'putGraph':
        out.push(insertSql('network', { id: o.g.id, json: json(o.g) }, true))
        break
      case 'delGraph':
        out.push({ sql: 'DELETE FROM network WHERE id = ?', params: [o.id] })
        break
      case 'putUser':
        out.push(insertSql('app_user', { id: o.u.id, name: o.u.name }, true))
        break
      case 'delUser':
        out.push({ sql: 'DELETE FROM app_user WHERE id = ?', params: [o.id] })
        break
      case 'setAuthor':
        out.push({ sql: `UPDATE ${AUTHORED[o.kind].table} SET created_by = ? WHERE id = ?`, params: [o.by ?? null, o.id] })
        break
      case 'delSource':
        // The quotes, their codings and the transcripts are deleted in cascade.
        out.push({ sql: 'DELETE FROM document WHERE id = ?', params: [o.id] })
        break
    }
  }
  out.push({
    sql: 'INSERT INTO event_log (ts, label, ops_json) VALUES (?, ?, ?)',
    params: [new Date().toISOString(), label, JSON.stringify(ops)],
  })
  return out
}
