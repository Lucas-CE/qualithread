// Links between quotes: "this quote contradicts / supports / explains that other one". In REFI-QDA they are Links
// between two selections (the same ones that relate codes), so they travel in the .qdpx with nothing special.

import type { Link, Project, Selection } from '../qdpx/model.ts'
import { tr } from '../i18n.ts'
import { newId } from './commands.ts'
import { pushGraphCleanup } from './network.ts'
import type { Command, Op } from './ops.ts'

/** Suggested relations between quotes (the person can type another). Existing links keep the name they were saved with. */
export const QUOTE_RELATIONS = tr(
  ['supports', 'contradicts', 'explains', 'expands', 'criticizes', 'is an example of', 'continues in'],
  ['apoya', 'contradice', 'explica', 'amplía', 'critica', 'es ejemplo de', 'continúa en'],
)

export interface QuoteLink {
  link: Link
  /** the other quote */
  other: Selection
  /** true if this quote is the origin (the arrow leaves from it) */
  outgoing: boolean
}

/** Links of a quote with other quotes, in the order of the other one's document. */
export function quoteLinks(p: Project, quotationId: string): QuoteLink[] {
  const out: QuoteLink[] = []
  for (const link of Object.values(p.links)) {
    const outgoing = link.originId === quotationId
    if (!outgoing && link.targetId !== quotationId) continue
    const other = p.selections[outgoing ? link.targetId : link.originId]
    if (other) out.push({ link, other, outgoing })
  }
  const order = new Map(p.sourceOrder.map((id, i) => [id, i]))
  const pos = (s: Selection) => ('start' in s.anchor ? s.anchor.start : 0)
  return out.sort((a, b) => (order.get(a.other.sourceId) ?? 0) - (order.get(b.other.sourceId) ?? 0) || pos(a.other) - pos(b.other))
}

/** Relations already used between quotes, the most used first, followed by the suggested ones. */
export function quoteRelations(p: Project): string[] {
  const count = new Map<string, number>()
  for (const l of Object.values(p.links)) {
    if (l.name && p.selections[l.originId] && p.selections[l.targetId]) count.set(l.name, (count.get(l.name) ?? 0) + 1)
  }
  const used = [...count].sort((a, b) => b[1] - a[1]).map(([n]) => n)
  return [...new Set([...used, ...QUOTE_RELATIONS])]
}

export function cmdLinkQuotes(p: Project, fromId: string, toId: string, name: string): (Command & { linkId: string }) | null {
  if (fromId === toId || !p.selections[fromId] || !p.selections[toId]) return null
  const rel = name.trim() || QUOTE_RELATIONS[0]
  // The same link twice adds nothing.
  const dup = Object.values(p.links).some((l) => l.originId === fromId && l.targetId === toId && (l.name ?? '') === rel)
  if (dup) return null
  const link: Link = { id: newId(), name: rel, direction: 'OneWay', originId: fromId, targetId: toId, noteIds: [] }
  const [from, to] = [short(p.selections[fromId]), short(p.selections[toId])]
  return {
    label: tr(`Link quotes: “${from}” ${rel} “${to}”`, `Vincular citas: «${from}» ${rel} «${to}»`),
    do: [{ op: 'putLink', l: link }],
    undo: [{ op: 'delLink', id: link.id }],
    linkId: link.id,
  }
}

/** Changes the relation of a link between quotes or reverses its direction. */
export function cmdUpdateQuoteLink(p: Project, linkId: string, patch: { name?: string; reverse?: boolean }): Command | null {
  const l = p.links[linkId]
  if (!l) return null
  const name = patch.name !== undefined ? patch.name.trim() || l.name : l.name
  if (name === l.name && !patch.reverse) return null
  const next: Link = { ...l, name, ...(patch.reverse ? { originId: l.targetId, targetId: l.originId } : {}) }
  const label = patch.reverse
    ? tr(`Reverse the link “${name}”`, `Invertir el vínculo «${name}»`)
    : tr(`Change the link “${l.name ?? ''}” to “${name}”`, `Cambiar el vínculo «${l.name ?? ''}» a «${name}»`)
  return { label, do: [{ op: 'putLink', l: next }], undo: [{ op: 'putLink', l }] }
}

export function cmdDeleteQuoteLink(p: Project, linkId: string): Command | null {
  const l = p.links[linkId]
  if (!l) return null
  const doOps: Op[] = []
  const undo: Op[] = []
  // If some network draws this link, the arrow goes with it.
  pushGraphCleanup(p, new Set([l.id]), new Map(), doOps, undo)
  doOps.push({ op: 'delLink', id: l.id })
  undo.unshift({ op: 'putLink', l })
  return { label: tr(`Remove the link “${l.name ?? ''}” between quotes`, `Quitar el vínculo «${l.name ?? ''}» entre citas`), do: doOps, undo }
}

function short(s: Selection): string {
  const t = s.name.replace(/\s+/g, ' ').trim()
  return t.length > 40 ? `${t.slice(0, 40)}…` : t || tr('quote', 'cita')
}
