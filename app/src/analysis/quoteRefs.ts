// The fixed number of each quote ("3:12": document 3, quote 12), the same one shown on its card, to cite it in reports.

import { anchorKey } from '../qdpx/anchors.ts'
import type { Project, Selection } from '../qdpx/model.ts'

// A project never changes in place: one look-up per version serves every card and report.
const cache = new WeakMap<Project, (q: Selection) => string>()

/**
 * Looks up the number of a quote; '' if it has none yet. Quotes with exactly the same anchor are a single card on
 * screen, so all of them carry the lowest number of the group.
 */
export function quoteRefs(p: Project): (q: Selection) => string {
  const known = cache.get(p)
  if (known) return known
  const ref = build(p)
  cache.set(p, ref)
  return ref
}

function build(p: Project): (q: Selection) => string {
  const bySource = new Map<string, Map<string, number>>()
  return (q) => {
    const doc = p.numbers?.[q.sourceId]?.n
    if (!doc) return ''
    let lowest = bySource.get(q.sourceId)
    if (!lowest) {
      lowest = new Map()
      for (const id of p.sources[q.sourceId]?.selectionIds ?? []) {
        const s = p.selections[id]
        const n = p.numbers?.[id]?.n
        if (!s || n === undefined) continue
        const k = anchorKey(s)
        lowest.set(k, Math.min(n, lowest.get(k) ?? n))
      }
      bySource.set(q.sourceId, lowest)
    }
    const n = lowest.get(anchorKey(q))
    return n === undefined ? '' : `${doc}:${n}`
  }
}
