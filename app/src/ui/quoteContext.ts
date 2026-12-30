// Trims the text around a quote to show it "quote first": at most one sentence (or ~120 characters) before and
// after, cutting at word boundaries. The long version ("More context") shows several paragraphs.

export interface QuoteContext {
  /** text before the quote (may start with "…") */
  before: string
  quote: string
  /** text after the quote (may end with "…") */
  after: string
}

/** Characters of context, at most, in the short version. */
export const SHORT_MAX = 120
/** Characters of context, at most, in the long version. */
export const LONG_MAX = 520

const ELLIPSIS = '…'
/** end of sentence: . ! ? … (and closing quotes or parentheses) */
const SENTENCE_END = /[.!?…]+["'»”’)\]]*/g
const hasLetters = (s: string) => /[\p{L}\p{N}]/u.test(s)

/** Cuts on the left at a word boundary so it fits in `max`. */
function clipLeft(s: string, max: number): string {
  if (s.length <= max) return s
  const tail = s.slice(s.length - max)
  const sp = tail.search(/\s/)
  return ELLIPSIS + (sp !== -1 && sp < max / 2 ? tail.slice(sp + 1) : tail).replace(/^\s+/, '')
}

/** Cuts on the right at a word boundary so it fits in `max`. */
function clipRight(s: string, max: number): string {
  if (s.length <= max) return s
  const head = s.slice(0, max)
  const sp = head.search(/\s\S*$/)
  return (sp > max / 2 ? head.slice(0, sp) : head).replace(/[\s,;:]+$/, '') + ELLIPSIS
}

/** What comes right before: the same paragraph, from the start of the sentence (or the previous one, if the quote starts one). */
function shortBefore(text: string, start: number, max: number): string {
  const from = Math.max(0, start - max * 5)
  let s = text.slice(from, start)
  const nl = s.lastIndexOf('\n')
  if (nl !== -1) s = s.slice(nl + 1)
  const body = s.replace(/\s+$/, '')
  // Start of the last sentence "with letters" before the quote.
  let cut = 0
  for (const m of body.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length
    if (end < body.length && /\s/.test(body[end]) && hasLetters(body.slice(end))) cut = end
  }
  return clipLeft(s.slice(cut).replace(/^\s+/, ''), max)
}

/** What comes right after: the rest of the sentence (or the next one, if the quote ends it), without leaving the paragraph. */
function shortAfter(text: string, end: number, max: number): string {
  const to = Math.min(text.length, end + max * 5)
  let s = text.slice(end, to)
  const nl = s.indexOf('\n')
  if (nl !== -1) s = s.slice(0, nl)
  for (const m of s.matchAll(SENTENCE_END)) {
    const stop = m.index + m[0].length
    const atBoundary = stop === s.length || /\s/.test(s[stop])
    if (atBoundary && hasLetters(s.slice(0, m.index))) return clipRight(s.slice(0, stop), max)
  }
  return clipRight(s.replace(/\s+$/, ''), max)
}

/** Several paragraphs before: starts at the beginning of a paragraph if there is one nearby; otherwise, at a word. */
function longBefore(text: string, start: number, max: number): string {
  const from = Math.max(0, start - max)
  let s = text.slice(from, start)
  if (from === 0) return s.replace(/^\s+/, '')
  const nl = s.indexOf('\n')
  if (nl !== -1 && nl < s.length / 2) return s.slice(nl + 1).replace(/^\s+/, '')
  return clipLeft(s, max - 1)
}

function longAfter(text: string, end: number, max: number): string {
  const to = Math.min(text.length, end + max)
  const s = text.slice(end, to)
  if (to === text.length) return s.replace(/\s+$/, '')
  const nl = s.lastIndexOf('\n')
  if (nl !== -1 && nl > s.length / 2) return s.slice(0, nl).replace(/\s+$/, '')
  return clipRight(s, max - 1)
}

/**
 * The text of the quote and what surrounds it.
 * - short (default): at most one sentence or ~120 characters on each side, without crossing paragraphs.
 * - long: several paragraphs, for "More context".
 * Spaces at the edge of the quote go to the context, so the quote reads clean.
 */
export function quoteContext(text: string, start: number, end: number, long = false): QuoteContext {
  start = Math.max(0, Math.min(start, text.length))
  end = Math.max(start, Math.min(end, text.length))
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  const quote = text.slice(start, end)
  if (long) return { before: longBefore(text, start, LONG_MAX), quote, after: longAfter(text, end, LONG_MAX) }
  return { before: shortBefore(text, start, SHORT_MAX), quote, after: shortAfter(text, end, SHORT_MAX) }
}

/** Does the long version show something the short one does not? (to offer "More context") */
export function hasMoreContext(text: string, start: number, end: number): boolean {
  const strip = (s: string) => s.replaceAll(ELLIPSIS, '').trim().length
  const a = quoteContext(text, start, end)
  const b = quoteContext(text, start, end, true)
  return strip(b.before) > strip(a.before) || strip(b.after) > strip(a.after)
}
