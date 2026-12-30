// How a quote is named for the researcher: “Quote 3:12” (document 3, quote 12; fixed numbers, see store/numbers.ts) and where it is
// (paragraph, page or time), instead of character positions that mean nothing to them.

import { paragraphAt } from '../../analysis/query.ts'
import { tr } from '../../i18n.ts'
import type { Project, Selection, Source } from '../../qdpx/model.ts'
import { formatMs } from '../helpers.ts'

/** Number of a quote shown as a card (`group`: the quotes with that same anchor); undefined if it has none yet. */
export function quoteNumber(p: Project, group: Selection[]): number | undefined {
  const ns = group.map((s) => p.numbers?.[s.id]?.n).filter((n) => n !== undefined)
  return ns.length ? Math.min(...ns) : undefined
}

/** Fixed number of the document in the project; 0 if it has none. */
export function documentNumber(p: Project, sourceId: string): number {
  return p.numbers?.[sourceId]?.n ?? 0
}

export { paragraphAt }

/** Where the quote is, in words: “paragraph 4”, “page 2”, “0:12 – 0:45”, “whole document”. */
export function quoteWhere(sel: Selection, src: Source): string {
  const a = sel.anchor
  switch (a.kind) {
    case 'whole':
      return tr('whole document', 'documento completo')
    case 'text':
      return src.text !== undefined ? tr(`paragraph ${paragraphAt(src.text, a.start)}`, `párrafo ${paragraphAt(src.text, a.start)}`) : tr('text not available', 'texto no disponible')
    case 'pdf':
      return tr(`page ${a.page + 1}`, `página ${a.page + 1}`)
    case 'picture':
      return tr('region of the image', 'región de la imagen')
    case 'av':
      return `${formatMs(a.beginMs)} – ${formatMs(a.endMs)}`
    case 'transcript':
      return a.beginMs !== undefined ? `${formatMs(a.beginMs)} – ${formatMs(a.endMs ?? a.beginMs)}` : tr('transcript', 'transcripción')
  }
}

/** Short identifier “3:12” (document:quote), the one used to cite in a report. */
export function quoteRef(doc: number, quote: number): string {
  return `${doc}:${quote}`
}
