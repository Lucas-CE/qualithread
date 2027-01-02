// Pseudonymize the project: names are replaced in the text of documents and transcripts (with the quotes and sync
// points placed again) and in names, comments, memos and definitions. A single undo.

import { replaceWritten } from '../analysis/chapter.ts'
import { pseudonymize, replacementChanges, type Replacement } from '../analysis/pseudo.ts'
import { locale, tr } from '../i18n.ts'
import type { Project, Source } from '../qdpx/model.ts'
import { applyChanges, mapThrough, type TextChange } from '../qdpx/textEdit.ts'
import { quotationName } from './commands.ts'
import type { Command, Op } from './ops.ts'
import { studyData, swapStudyTexts } from './study.ts'

export interface PseudoStats {
  /** occurrences replaced in the text of documents and transcripts */
  inTexts: number
  /** documents whose text changed */
  sources: number
  /** names, comments, memos and definitions that changed */
  fields: number
  /** documents whose original file (Word, PDF, image, audio, video) may still have the names */
  originals: string[]
}

export function cmdPseudonymize(p: Project, reps: Replacement[]): (Command & PseudoStats) | null {
  const live = reps.filter((r) => r.term.trim())
  if (!live.length) return null
  const doOps: Op[] = []
  const undo: Op[] = []
  const stats: PseudoStats = { inTexts: 0, sources: 0, fields: 0, originals: [] }
  const swap = (s: string | undefined) => (s === undefined ? s : pseudonymize(s, live))
  // changes per anchored text: document (sourceId) or transcript (transcriptId)
  const moves = new Map<string, { changes: TextChange[]; oldText: string; newText: string }>()

  for (const id of p.sourceOrder) {
    const s = p.sources[id]
    if (!s) continue
    let next: Source = { ...s, name: swap(s.name)!, description: swap(s.description) }
    let touched = next.name !== s.name || next.description !== s.description
    if (touched) stats.fields++
    if (s.text !== undefined) {
      const changes = replacementChanges(s.text, live)
      if (changes.length) {
        const text = applyChanges(s.text, changes)
        moves.set(id, { changes, oldText: s.text, newText: text })
        // The original Word has the names: it stops being exported (undoing brings it back).
        next = { ...next, text, richFile: undefined }
        stats.inTexts += changes.length
        touched = true
      }
    }
    const transcripts = s.transcripts.map((t) => {
      if (t.text === undefined) return t
      const changes = replacementChanges(t.text, live)
      if (!changes.length) return t
      const text = applyChanges(t.text, changes)
      moves.set(t.id, { changes, oldText: t.text, newText: text })
      stats.inTexts += changes.length
      return { ...t, text, syncPoints: t.syncPoints.map((sp) => ({ ...sp, position: mapThrough(changes, sp.position, 'start') })) }
    })
    if (transcripts.some((t, i) => t !== s.transcripts[i])) {
      next = { ...next, transcripts }
      touched = true
    }
    if (touched) {
      if (next.text !== s.text || next.transcripts !== s.transcripts) stats.sources++
      doOps.push({ op: 'putSource', s: next })
      undo.unshift({ op: 'putSource', s })
    }
    // The PDF, image or audio still have the names: they cannot be pseudonymized from here.
    if (s.mediaFile && (next.text !== s.text || next.transcripts !== s.transcripts)) stats.originals.push(s.name)
  }

  for (const q of Object.values(p.selections)) {
    const a = q.anchor
    const key = a.kind === 'text' ? q.sourceId : a.kind === 'transcript' ? a.transcriptId : undefined
    const mv = key ? moves.get(key) : undefined
    let next = { ...q, name: swap(q.name)!, description: swap(q.description) }
    if (mv && (a.kind === 'text' || a.kind === 'transcript')) {
      const start = mapThrough(mv.changes, a.start, 'start')
      const end = mapThrough(mv.changes, a.end, 'end')
      const auto = q.name === quotationName(mv.oldText.slice(a.start, a.end))
      next = { ...next, anchor: { ...a, start, end }, name: auto ? quotationName(mv.newText.slice(start, end)) : next.name }
    }
    if (next.name !== q.name || next.description !== q.description || next.anchor !== q.anchor) {
      if (next.name !== q.name || next.description !== q.description) stats.fields++
      doOps.push({ op: 'putQuotation', q: next })
      undo.unshift({ op: 'putQuotation', q })
    }
  }
  for (const n of Object.values(p.notes)) {
    const kind = studyData(n)?.kind
    const text = kind === 'finding' || kind === 'section' ? replaceWritten(n.text, (s) => replacementChanges(s, live)) : swap(n.text)!
    const next = { ...n, name: swap(n.name)!, text, description: swapStudyTexts(n.description, (s) => pseudonymize(s, live)) }
    if (next.name !== n.name || next.text !== n.text || next.description !== n.description) {
      stats.fields++
      doOps.push({ op: 'putNote', note: next })
      undo.unshift({ op: 'putNote', note: n })
    }
  }
  for (const c of Object.values(p.codes)) {
    const next = { ...c, name: swap(c.name)!, description: swap(c.description) }
    if (next.name !== c.name || next.description !== c.description) {
      stats.fields++
      doOps.push({ op: 'putCode', code: next })
      undo.unshift({ op: 'putCode', code: c })
    }
  }
  const name = swap(p.name)!
  const desc = swap(p.description)
  if (name !== p.name || desc !== p.description) {
    stats.fields++
    doOps.push({ op: 'putProject', name, description: desc })
    undo.unshift({ op: 'putProject', name: p.name, description: p.description })
  }
  if (!doOps.length) return null
  const count = stats.inTexts.toLocaleString(locale)
  const one = live.length === 1 ? live[0].term.trim() : ''
  const label = tr(
    `Pseudonymize ${one ? `“${one}”` : `${live.length} names`} (${count} in the text)`,
    `Seudonimizar ${one ? `«${one}»` : `${live.length} nombres`} (${count} en el texto)`,
  )
  return { label, do: doOps, undo, ...stats }
}
