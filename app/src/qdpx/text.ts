// Text positions in REFI-QDA and how to translate them to JavaScript indices.
//
// The standard says positions are "characters", but each program reads that differently:
// - ATLAS.ti counts \r\n line breaks as 1 character even if the .txt has them as 2.
// - Characters outside the basic plane (emojis, etc.) are 1 code point but 2 UTF-16 units.
// - In practice the end is exclusive, but not every exporter respects it.
// Instead of guessing by vendor, we try the possible interpretations on each document and choose the one that makes
// the most quotes match their name (ATLAS.ti names each quote with its text) or, if the quotes have no name (NVivo),
// the one that leaves the most quotes starting and ending at word boundaries.

import type { OffsetMode, TextVerification } from './model.ts'

export interface RawTextSelection {
  id: string
  name: string
  start: number
  end: number
}

export interface ResolvedSelection {
  id: string
  /** UTF-16 indices over the chosen text */
  start: number
  end: number
  check: 'ok' | 'no-coincide' | 'sin-nombre'
  outOfRange: boolean
}

export interface ResolvedText {
  text: string
  mode: OffsetMode
  selections: ResolvedSelection[]
  verification: TextVerification
}

const ELLIPSIS = /(…|\.\.\.)\s*$/

/** Normalizes for comparing: collapsed spaces, straight instead of curly quotation marks, NFC. */
export function normalizeForCompare(s: string): string {
  return s
    .normalize('NFC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Does the quote's name look like its text? (rules out "Quotation 6:1", "Quote 3", "Cita 3", empty names, etc.) */
export function nameIsText(name: string): boolean {
  const n = name.trim()
  if (n.length < 3) return false
  if (/^(quotation|quote|cita|selection|selección|segment|segmento)\s*[\d:.\s]+$/i.test(n)) return false
  return true
}

/** Compares the anchored text with the quote's name, tolerating names cut short with "…". */
export function textMatchesName(extracted: string, name: string): boolean {
  const truncated = ELLIPSIS.test(name)
  const n = normalizeForCompare(name.replace(ELLIPSIS, ''))
  const e = normalizeForCompare(extracted)
  if (!n) return false
  if (truncated) return e.startsWith(n) || n.startsWith(e)
  return e === n
}

const WORD = /[\p{L}\p{N}]/u

function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && WORD.test(ch)
}

/** Does the quote start and end at a word boundary? (criterion when there are no names) */
function onWordBoundaries(text: string, start: number, end: number): boolean {
  const startOk = start === 0 || !isWordChar(text[start - 1]) || !isWordChar(text[start])
  const endOk = end >= text.length || !isWordChar(text[end - 1]) || !isWordChar(text[end])
  return startOk && endOk
}

/** Table code point → UTF-16 index (only needed if there are surrogate pairs). */
function codepointIndex(text: string): number[] {
  const map: number[] = []
  let u = 0
  for (const ch of text) {
    map.push(u)
    u += ch.length
  }
  map.push(u)
  return map
}

interface Candidate {
  mode: OffsetMode
  text: string
  toUtf16: (pos: number) => number
  maxPos: number
}

function buildCandidates(raw: string): Candidate[] {
  const hasCRLF = raw.includes('\r')
  const variants: { newline: OffsetMode['newline']; text: string }[] = [
    { newline: 'lf', text: raw.replace(/\r\n?/g, '\n') },
  ]
  if (hasCRLF) variants.push({ newline: 'raw', text: raw })

  const out: Candidate[] = []
  for (const v of variants) {
    const hasSurrogates = /[\uD800-\uDFFF]/.test(v.text)
    const units: OffsetMode['unit'][] = hasSurrogates ? ['codepoint', 'utf16'] : ['codepoint']
    for (const unit of units) {
      let toUtf16: (p: number) => number
      let maxPos: number
      if (unit === 'codepoint' && hasSurrogates) {
        const map = codepointIndex(v.text)
        toUtf16 = (p) => map[Math.max(0, Math.min(p, map.length - 1))]
        maxPos = map.length - 1
      } else {
        toUtf16 = (p) => Math.max(0, Math.min(p, v.text.length))
        maxPos = v.text.length
      }
      for (const end of ['exclusive', 'inclusive'] as const) {
        out.push({ mode: { newline: v.newline, unit, end }, text: v.text, toUtf16, maxPos })
      }
    }
  }
  return out
}

function apply(c: Candidate, s: RawTextSelection): { start: number; end: number; outOfRange: boolean } {
  const rawEnd = c.mode.end === 'inclusive' ? s.end + 1 : s.end
  const outOfRange = s.start < 0 || rawEnd > c.maxPos || s.start > rawEnd
  const start = c.toUtf16(Math.min(s.start, rawEnd))
  const end = c.toUtf16(Math.max(s.start, rawEnd))
  return { start, end, outOfRange }
}

/**
 * Chooses the interpretation of positions that best fits this document and returns the text to show, the quotes
 * converted to UTF-16 indices and the result of the verification.
 */
export function resolveTextSelections(raw: string, selections: RawTextSelection[]): ResolvedText {
  const candidates = buildCandidates(raw)
  const named = selections.filter((s) => nameIsText(s.name))
  const method: TextVerification['method'] =
    selections.length === 0 ? 'sin-citas' : named.length > 0 ? 'nombres' : 'bordes-de-palabra'

  let best = candidates[0]
  let bestScore = -1
  for (const c of candidates) {
    let score = 0
    for (const s of selections) {
      const { start, end, outOfRange } = apply(c, s)
      if (outOfRange) {
        score -= 1
        continue
      }
      if (method === 'nombres') {
        if (nameIsText(s.name) && textMatchesName(c.text.slice(start, end), s.name)) score += 1
      } else if (onWordBoundaries(c.text, start, end)) {
        score += 1
      }
    }
    // On a tie the first one wins (lf, codepoint, exclusive): the order of buildCandidates is the preference.
    if (score > bestScore) {
      best = c
      bestScore = score
    }
  }

  let ok = 0
  let checked = 0
  const resolved: ResolvedSelection[] = selections.map((s) => {
    const { start, end, outOfRange } = apply(best, s)
    let check: ResolvedSelection['check'] = 'sin-nombre'
    if (nameIsText(s.name)) {
      checked++
      if (!outOfRange && textMatchesName(best.text.slice(start, end), s.name)) {
        check = 'ok'
        ok++
      } else {
        check = 'no-coincide'
      }
    }
    return { id: s.id, start, end, check, outOfRange }
  })

  return {
    text: best.text,
    mode: best.mode,
    selections: resolved,
    verification: { checked, ok, unverifiable: selections.length - checked, method },
  }
}

/** Converts positions of a SyncPoint (in code points) to UTF-16 over an already normalized text. */
export function positionToUtf16(text: string, pos: number): number {
  if (!/[\uD800-\uDFFF]/.test(text)) return Math.max(0, Math.min(pos, text.length))
  const map = codepointIndex(text)
  return map[Math.max(0, Math.min(pos, map.length - 1))]
}
