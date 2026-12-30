// Auto-coding: search for terms in the full text of the documents and propose passages (the word, its
// sentence or its paragraph) to code them all at once.
// Pure functions: the UI shows the results and the command (store/autocode.ts) applies them.

import { tr } from '../i18n.ts'
import type { Project, Source } from '../qdpx/model.ts'
import { fold } from './query.ts'

export type Unit = 'palabra' | 'oracion' | 'parrafo'

export const UNIT_LABEL: Record<Unit, string> = {
  palabra: tr('Just the word', 'Solo la palabra'),
  oracion: tr('The sentence', 'La oración'),
  parrafo: tr('The paragraph', 'El párrafo'),
}

export interface AutoQuery {
  /** one or more terms separated by commas (any of them counts) */
  terms: string
  /** whole words only ("stress" does not match "stressful") */
  wholeWord?: boolean
  unit: Unit
  /** documents to search in; empty or missing = all */
  sourceIds?: string[]
}

export interface Hit {
  sourceId: string
  /** passage to code */
  start: number
  end: number
  /** where each term matched within the document (to highlight it) */
  matches: { start: number; end: number }[]
}

/** Search terms: separated by comma or line break, without repeats, the long ones first. */
export function parseTerms(s: string): string[] {
  const out = new Set<string>()
  for (const t of s.split(/[,\n;]/)) {
    const v = foldAligned(t.trim().replace(/\s+/g, ' '))
    // A single letter is not a term (and while typing it would match every "R:" in the transcript).
    if (v.length >= 2) out.add(v)
  }
  return [...out].sort((a, b) => b.length - a.length)
}

/**
 * Lowercase and without accents, with the same length as the original (so that positions match). The curly
 * apostrophe counts as the straight one: "don't" is typed one way and Word writes it the other way.
 */
export function foldAligned(s: string): string {
  let out = ''
  for (const ch of s) {
    const f = ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace('’', "'")
    // If a character does not reduce to a single one (ligatures, etc.), it stays in lowercase as is.
    out += f.length === ch.length ? f : ch.toLowerCase().length === ch.length ? ch.toLowerCase() : ch
  }
  return out
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const WORD = /[\p{L}\p{N}]/u

export function findHits(p: Project, q: AutoQuery): Hit[] {
  const terms = parseTerms(q.terms)
  if (!terms.length) return []
  const body = terms.map((t) => escape(t).replace(/ /g, '\\s+')).join('|')
  const re = new RegExp(q.wholeWord ? `(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])` : `(?:${body})`, 'gu')
  const only = q.sourceIds?.length ? new Set(q.sourceIds) : null
  const hits: Hit[] = []
  for (const id of p.sourceOrder) {
    const src = p.sources[id]
    if (!src?.text || (only && !only.has(id))) continue
    const text = src.text
    const folded = foldAligned(text)
    // Same length as `text`, so the positions are good for both.
    const flowing = src.kind === 'pdf' ? joinPrintedLines(text) : text
    let last: Hit | undefined
    for (const m of folded.matchAll(re)) {
      const ms = m.index
      const me = ms + m[0].length
      const [s, e] = unitAround(flowing, ms, me, q.unit)
      // Several matches in the same passage (or in passages that touch) are a single passage.
      if (last && s <= last.end) {
        last.end = Math.max(last.end, e)
        last.matches.push({ start: ms, end: me })
      } else {
        last = { sourceId: id, start: s, end: e, matches: [{ start: ms, end: me }] }
        hits.push(last)
      }
    }
  }
  return hits
}

const foldedText = new WeakMap<Source, string>()

/**
 * First places where this appears in the documents, coded or not, for the search box: at most two per document, so
 * one interview does not take all the room. Runs on each key press: only documents that contain it are aligned.
 */
export function searchTexts(p: Project, query: string, max: number): { sourceId: string; start: number; end: number }[] {
  const needle = foldAligned(query.trim())
  const out: { sourceId: string; start: number; end: number }[] = []
  if (!needle) return out
  const quick = fold(needle)
  for (const id of p.sourceOrder) {
    const src = p.sources[id]
    if (!src?.text) continue
    let text = foldedText.get(src)
    if (text === undefined) {
      if (!fold(src.text).includes(quick)) continue
      text = foldAligned(src.text)
      foldedText.set(src, text)
    }
    for (let i = text.indexOf(needle), n = 0; i !== -1 && n < 2; i = text.indexOf(needle, i + needle.length), n++) {
      out.push({ sourceId: id, start: i, end: i + needle.length })
      if (out.length === max) return out
    }
  }
  return out
}

/**
 * The text of a PDF has a line break at the end of each printed line. Here the breaks in the middle of a paragraph
 * become spaces (same length, so positions match): a line about as long as the others goes on in the next one; a
 * short one is a heading or the end of its paragraph.
 */
export function joinPrintedLines(text: string): string {
  const lines = text.split('\n')
  const sizes = lines.map((l) => l.trimEnd().length).filter((n) => n > 20).sort((a, b) => a - b)
  const usual = sizes[Math.floor(sizes.length / 2)] ?? 0
  let out = ''
  lines.forEach((line, i) => {
    const next = lines[i + 1]
    out += line
    if (next !== undefined) out += usual && next.trim() && line.trimEnd().length >= usual * 0.75 ? ' ' : '\n'
  })
  return out
}

/** The passage around a match, without spaces at the edges. */
export function unitAround(text: string, s: number, e: number, unit: Unit): [number, number] {
  let a = s
  let b = e
  if (unit === 'palabra') {
    while (a > 0 && WORD.test(text[a - 1])) a--
    while (b < text.length && WORD.test(text[b])) b++
    return [a, b]
  }
  // Paragraph: between line breaks.
  const ps = text.lastIndexOf('\n', s - 1) + 1
  const nl = text.indexOf('\n', e)
  const pe = nl === -1 ? text.length : nl
  if (unit === 'parrafo') {
    a = ps
    b = pe
  } else {
    // Sentence: from after the last . ! ? … (followed by a space) to the next one, within the paragraph.
    a = ps
    for (let i = s - 1; i > ps; i--) {
      if (/\s/.test(text[i]) && /[.!?…]/.test(text[i - 1])) {
        a = i
        break
      }
    }
    b = pe
    for (let i = Math.max(e, s + 1); i < pe; i++) {
      if (/[.!?…]/.test(text[i]) && (i + 1 >= pe || /[\s"'’”»)]/.test(text[i + 1]))) {
        b = i + 1
        while (b < pe && /["'’”»)]/.test(text[b])) b++
        break
      }
    }
  }
  while (a < b && /\s/.test(text[a])) a++
  while (b > a && /\s/.test(text[b - 1])) b--
  return [a, Math.max(b, e)]
}

/** If there is already a quote with exactly that passage, which one it is (so as not to duplicate it). */
export function existingQuote(p: Project, h: Pick<Hit, 'sourceId' | 'start' | 'end'>): string | undefined {
  for (const id of p.sources[h.sourceId]?.selectionIds ?? []) {
    const a = p.selections[id]?.anchor
    if (a?.kind === 'text' && a.start === h.start && a.end === h.end) return id
  }
  return undefined
}

/** Whether the passage is already coded with that code (with an identical quote). */
export function alreadyCoded(p: Project, h: Pick<Hit, 'sourceId' | 'start' | 'end'>, codeId: string): boolean {
  const q = existingQuote(p, h)
  return !!q && p.selections[q].codingIds.some((c) => p.codings[c]?.codeId === codeId)
}
