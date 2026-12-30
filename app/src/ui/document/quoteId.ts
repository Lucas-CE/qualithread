// How a quote is named for the researcher: “Quote 3:12” (document 3, quote 12 in reading order) and where it is
// (paragraph, page or time), instead of character positions that mean nothing to them.

import { tr } from '../../i18n.ts'
import type { Project, Selection, Source } from '../../qdpx/model.ts'
import { formatMs, groupSelections } from '../helpers.ts'

/**
 * Number of each quote within its document (from 1), in reading order: first those of the whole document, then by
 * position in the text, page, time or place in the image. Quotes with the same anchor are shown as a single card, so
 * they share a number.
 */
export function quoteNumbers(sels: Selection[]): Map<string, number> {
  const out = new Map<string, number>()
  groupSelections(sels).forEach((g, i) => g.forEach((s) => out.set(s.id, i + 1)))
  return out
}

/** Number of the document in the project (from 1), in the order of the document list; 0 if it is not there. */
export function documentNumber(p: Project, sourceId: string): number {
  return p.sourceOrder.indexOf(sourceId) + 1
}

/** Paragraph (from 1) where position `pos` starts: each line with text counts as a paragraph. */
export function paragraphAt(text: string, pos: number): number {
  let n = 0
  for (const m of text.matchAll(/[^\n]+/g)) {
    if (m.index > pos) break
    if (m[0].trim()) n++
  }
  return Math.max(1, n)
}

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
