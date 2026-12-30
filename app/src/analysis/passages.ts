// NVivo exports one quote per code: a paragraph with six codes arrives as six quotes with the same anchor. The
// project keeps them as they came, to export them unchanged, but for reading and counting they are a single quote.

import { anchorKey } from '../qdpx/anchors.ts'
import type { Coding, Project, Selection } from '../qdpx/model.ts'

// A project never changes in place: one view per version serves every table and report.
const cache = new WeakMap<Project, Project>()

/**
 * The project with one quote per passage, carrying the codes, comments and memos of all the quotes with that same
 * anchor. Without it, searching for two codes at once finds nothing in a project from NVivo. Read only: edits use
 * the original project. Returns the same object if no quote repeats a passage.
 */
export function onePerPassage(p: Project): Project {
  const known = cache.get(p)
  if (known) return known
  const view = build(p)
  cache.set(p, view)
  cache.set(view, view)
  return view
}

function build(p: Project): Project {
  const selections: Record<string, Selection> = { ...p.selections }
  const codings: Record<string, Coding> = { ...p.codings }
  const sources = { ...p.sources }
  let merged = false
  for (const src of Object.values(p.sources)) {
    const groups = new Map<string, Selection[]>()
    for (const id of src.selectionIds) {
      const q = p.selections[id]
      if (!q) continue
      const k = anchorKey(q)
      const g = groups.get(k)
      if (g) g.push(q)
      else groups.set(k, [q])
    }
    const gone = new Set<string>()
    for (const group of groups.values()) {
      if (group.length === 1) continue
      // The one with the lowest number stands for all: it is the number shown on screen.
      const n = (q: Selection) => p.numbers?.[q.id]?.n ?? Infinity
      const lead = group.reduce((a, b) => (n(b) < n(a) ? b : a))
      const all = [lead, ...group.filter((q) => q !== lead)]
      selections[lead.id] = {
        ...lead,
        name: lead.name || (all.find((q) => q.name)?.name ?? ''),
        description: [...new Set(all.map((q) => q.description?.trim()).filter(Boolean))].join('\n') || undefined,
        codingIds: all.flatMap((q) => q.codingIds),
        noteIds: [...new Set(all.flatMap((q) => q.noteIds))],
      }
      for (const q of all.slice(1)) {
        delete selections[q.id]
        gone.add(q.id)
        // A coding without an author belongs to whoever created its quote.
        for (const id of q.codingIds) if (codings[id]) codings[id] = { ...codings[id], selectionId: lead.id, createdBy: codings[id].createdBy ?? q.createdBy }
      }
    }
    if (gone.size) {
      merged = true
      sources[src.id] = { ...src, selectionIds: src.selectionIds.filter((id) => !gone.has(id)) }
    }
  }
  return merged ? { ...p, sources, selections, codings } : p
}
