// Fixed numbers of documents and quotes (“Quote 2:3” = document 2, quote 3), the ones people write down in memos and
// in the text of their thesis. A number is given once and never changes or gets reused, even if the quote or its
// document is deleted: that is why the list only grows, and lives apart from quotes and documents (undoing, replacing
// or deleting them does not touch it).

import { anchorKey, inReadingOrder } from '../qdpx/anchors.ts'
import type { Numbers, Project } from '../qdpx/model.ts'
import type { Row, Stmt } from './db.ts'

/** Scope of document numbers; that of quotes is the id of their document. */
export const DOCS = ''

export const NUMBERING_TABLE = 'CREATE TABLE IF NOT EXISTS numbering (id TEXT PRIMARY KEY, scope TEXT NOT NULL, n INTEGER NOT NULL)'

/**
 * The project with a number for each document and quote that has none, after the last one given in its scope: new
 * quotes in reading order. Quotes with the same anchor are shown as one, so they share a number. `prev`: the project
 * before the change, to know which one moved when two of those separate. `added`: what must be saved.
 */
export function withNumbers(p: Project, prev?: Project): { project: Project; added: Numbers } {
  const known = p.numbers ?? {}
  const added: Numbers = {}
  const last = new Map<string, number>()
  for (const { scope, n } of Object.values(known)) last.set(scope, Math.max(last.get(scope) ?? 0, n))
  const give = (id: string, scope: string, n?: number) => {
    n ??= (last.get(scope) ?? 0) + 1
    last.set(scope, Math.max(last.get(scope) ?? 0, n))
    added[id] = { scope, n }
  }
  for (const sid of p.sourceOrder) {
    if (!known[sid]) give(sid, DOCS)
    const src = p.sources[sid]
    // Nothing in this document has changed since it was numbered.
    if (!src || (prev?.numbers === known && prev.sources[sid]?.selectionIds === src.selectionIds && src.selectionIds.every((id) => prev.selections[id]?.anchor === p.selections[id]?.anchor))) continue
    const quotes = src.selectionIds.map((id) => p.selections[id]).filter(Boolean)
    const byAnchor = new Map<string, number>()
    const anchorOf = new Map<number, string>()
    const pending = []
    const moved = (id: string) => (prev?.selections[id] && anchorKey(prev.selections[id]) !== anchorKey(p.selections[id]) ? 1 : 0)
    for (const q of [...quotes].sort((a, b) => moved(a.id) - moved(b.id))) {
      const k = anchorKey(q)
      const n = known[q.id]?.n
      const owner = n === undefined ? undefined : anchorOf.get(n)
      if (n === undefined || (owner !== undefined && owner !== k)) {
        pending.push(q)
        continue
      }
      anchorOf.set(n, k)
      byAnchor.set(k, Math.min(byAnchor.get(k) ?? n, n))
    }
    for (const q of inReadingOrder(pending)) {
      const k = anchorKey(q)
      give(q.id, sid, byAnchor.get(k))
      byAnchor.set(k, added[q.id].n)
    }
  }
  if (!Object.keys(added).length) return { project: p, added }
  return { project: { ...p, numbers: { ...known, ...added } }, added }
}

export function numbersToSql(added: Numbers): Stmt[] {
  return Object.entries(added).map(([id, { scope, n }]) => ({
    sql: 'INSERT INTO numbering (id, scope, n) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET n = excluded.n',
    params: [id, scope, n],
  }))
}

export function numbersFromRows(rows: Row[]): Numbers {
  return Object.fromEntries(rows.map((r) => [String(r.id), { scope: String(r.scope), n: Number(r.n) }]))
}
