// Search by meaning: split the documents into paragraphs or sentences and sort them by how much they resemble
// what is being searched for (a phrase, or the quotes of a code). The vectors come from a model that runs on the computer.

import type { Project } from '../qdpx/model.ts'
import { paragraphSegments } from '../qdpx/textEdit.ts'
import { dot } from './suggest.ts'
import { isEnglish } from './words.ts'

export type MeaningUnit = 'oracion' | 'parrafo'

export interface Passage {
  sourceId: string
  start: number
  end: number
  text: string
}

/** Very short passages ("Yes.", "Q: And?") say nothing on their own. */
const MIN_CHARS = 25

/** The sentences in a stretch of text: up to . ! ? … (with closing quotation marks or parentheses), without the spaces at the edges. */
export function sentences(text: string, from = 0, to = text.length): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = []
  const re = /[^.!?…]+(?:[.!?…]+["'’”»)]*|$)/g
  const part = text.slice(from, to)
  for (const m of part.matchAll(re)) {
    let s = from + m.index
    let e = s + m[0].length
    while (s < e && /\s/.test(text[s])) s++
    while (e > s && /\s/.test(text[e - 1])) e--
    if (e > s) out.push({ start: s, end: e })
  }
  return out
}

/**
 * A paragraph that is an interviewer's question. In Spanish it starts with "P:", "E:", "Entrevistador/a:", "Pregunta:".
 * In English, with "Q:", "I:", "Interviewer:", "Question:"; "P:" is the participant there, and "I – " is someone
 * talking about themselves, so each document uses the marks of its own language.
 */
const INTERVIEWER = {
  es: /^\s*(P|E|I|Entrevistador[a]?|Entrevista|Pregunta)\s*[:.\-–—]\s/i,
  en: /^\s*(I\s*[:.]|(Q|Interviewer|Interview|Question)\s*[:.\-–—])\s/i,
}

/** Paragraphs or sentences of the text documents (all, or those in `sourceIds`), without the questions if asked. */
export function passages(p: Project, unit: MeaningUnit, sourceIds?: string[], skipQuestions = false): Passage[] {
  const ids = sourceIds?.length ? sourceIds : p.sourceOrder
  const out: Passage[] = []
  for (const id of ids) {
    const text = p.sources[id]?.text
    if (!text || p.sources[id].kind !== 'text') continue
    const interviewer = isEnglish(text) ? INTERVIEWER.en : INTERVIEWER.es
    for (const para of paragraphSegments(text)) {
      if (skipQuestions && interviewer.test(para.text)) continue
      const spans = unit === 'parrafo' ? [para] : sentences(text, para.start, para.end)
      for (const s of spans) {
        const t = text.slice(s.start, s.end).replace(/\s+/g, ' ').trim()
        if (t.length >= MIN_CHARS) out.push({ sourceId: id, start: s.start, end: s.end, text: t })
      }
    }
  }
  return out
}

/**
 * Score of each passage: with a single query, its cosine; with several (the quotes of a code), the average of
 * its three highest cosines, so that resembling several quotes weighs more than resembling just one.
 */
export function rankByMeaning(queries: ArrayLike<number>[], vecs: ArrayLike<number>[]): number[] {
  return vecs.map((v) => {
    const sims = queries.map((q) => dot(q, v)).sort((a, b) => b - a)
    const top = sims.slice(0, 3)
    return top.reduce((a, b) => a + b, 0) / Math.max(1, top.length)
  })
}

/** Is the passage already inside (or over) a quote with that code? */
export function coveredByCode(p: Project, ps: Pick<Passage, 'sourceId' | 'start' | 'end'>, codeId: string): boolean {
  for (const id of p.sources[ps.sourceId]?.selectionIds ?? []) {
    const q = p.selections[id]
    const a = q?.anchor
    if (a?.kind !== 'text' || a.end <= ps.start || a.start >= ps.end) continue
    const overlap = Math.min(a.end, ps.end) - Math.max(a.start, ps.start)
    if (overlap >= (ps.end - ps.start) / 2 && q.codingIds.some((c) => p.codings[c]?.codeId === codeId)) return true
  }
  return false
}
