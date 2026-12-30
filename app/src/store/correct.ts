// Correct the text of a document or a transcript without losing the quotes: each quote is placed again on the
// same words (see qdpx/textEdit.ts). A quote whose whole text was deleted is removed.

import type { Project, Source } from '../qdpx/model.ts'
import { tr } from '../i18n.ts'
import { applyChanges, mapThrough, paragraphSegments, segmentChanges, type TextChange } from '../qdpx/textEdit.ts'
import { cmdDeleteQuotation, combine, quotationName } from './commands.ts'
import type { Command, Op } from './ops.ts'

export type Correction = Command & { dropped: number }

/**
 * Moves the quotes `ids` (with position anchors on `oldText`) to the corrected text. Those left without text are
 * deleted; those named after their text take the name of the new text.
 */
export function remapQuotes(p: Project, ids: string[], oldText: string, newText: string, changes: TextChange[]): { doOps: Op[]; undo: Op[]; drops: Command[] } {
  const doOps: Op[] = []
  const undo: Op[] = []
  const drops: Command[] = []
  for (const id of ids) {
    const q = p.selections[id]
    const a = q?.anchor
    if (!q || !a || (a.kind !== 'text' && a.kind !== 'transcript')) continue
    const start = mapThrough(changes, a.start, 'start')
    const end = mapThrough(changes, a.end, 'end')
    if (end <= start) {
      const del = cmdDeleteQuotation(p, id)
      if (del) drops.push(del)
      continue
    }
    if (start === a.start && end === a.end) continue
    const name = q.name === quotationName(oldText.slice(a.start, a.end)) ? quotationName(newText.slice(start, end)) : q.name
    doOps.push({ op: 'putQuotation', q: { ...q, name, anchor: { ...a, start, end } } })
    undo.push({ op: 'putQuotation', q })
  }
  return { doOps, undo, drops }
}

/** Builds the command: first the corrected document with its quotes placed again, then the quotes that are deleted. */
export function correction(label: string, before: Source, after: Source, moved: ReturnType<typeof remapQuotes>): Correction {
  const edit: Command = { label: '', do: [{ op: 'putSource', s: after }, ...moved.doOps], undo: [...moved.undo, { op: 'putSource', s: before }] }
  return { ...combine(label, [edit, ...moved.drops])!, dropped: moved.drops.length }
}

/**
 * Corrects a text document paragraph by paragraph (`bodies[i]` replaces paragraph i of `paragraphSegments`).
 * The original Word or ODT no longer matches the text, so it stops being exported (undoing brings it back).
 */
export function cmdEditSourceText(p: Project, sourceId: string, bodies: string[]): Correction | null {
  const s = p.sources[sourceId]
  if (!s || s.kind !== 'text' || s.text === undefined) return null
  const segs = paragraphSegments(s.text)
  if (bodies.length !== segs.length) return null
  const changes = segmentChanges(segs, bodies)
  if (!changes.length) return null
  const text = applyChanges(s.text, changes)
  const ids = s.selectionIds.filter((id) => p.selections[id]?.anchor.kind === 'text')
  return correction(tr(`Correct the text of ${s.name}`, `Corregir el texto de ${s.name}`), s, { ...s, text, richFile: undefined }, remapQuotes(p, ids, s.text, text, changes))
}
