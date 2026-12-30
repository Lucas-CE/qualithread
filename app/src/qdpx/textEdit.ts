// Correct a text that already has quotes: we work out what changed and take each old position to the new one, so the
// quotes and the sync points keep marking the same thing.

/** An edit: in [start, end) of the old text there is now `insert`. */
export interface TextChange {
  start: number
  end: number
  insert: string
}

/** Smallest change between two texts: common prefix and suffix, and the middle replaced. */
export function diffText(before: string, after: string): TextChange | null {
  if (before === after) return null
  let a = 0
  const max = Math.min(before.length, after.length)
  while (a < max && before[a] === after[a]) a++
  let b = 0
  while (b < max - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++
  return { start: a, end: before.length - b, insert: after.slice(a, after.length - b) }
}

const TOKEN = /\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu
/** Beyond this (tokens × tokens) only the smallest change is used, so the page does not hang. */
const MAX_CELLS = 4_000_000

/**
 * The changes between two texts, word by word: correcting two words of a paragraph gives two separate changes,
 * and what lies between them (and its quotes) is not touched.
 */
export function diffChanges(before: string, after: string): TextChange[] {
  const outer = diffText(before, after)
  if (!outer) return []
  // Only the differing middle is compared, extended to word boundaries so no token is split.
  let a0 = outer.start
  while (a0 > 0 && /[\p{L}\p{N}]/u.test(before[a0 - 1])) a0--
  const tail = before.length - outer.end
  let tailCut = tail
  while (tailCut > 0 && /[\p{L}\p{N}]/u.test(before[before.length - tailCut])) tailCut--
  const b0 = a0
  const A = before.slice(a0, before.length - tailCut)
  const B = after.slice(b0, after.length - tailCut)
  const ta = A.match(TOKEN) ?? []
  const tb = B.match(TOKEN) ?? []
  const n = ta.length
  const m = tb.length
  if (n * m > MAX_CELLS) return [outer]
  // LCS over tokens (table from the end, to rebuild forwards).
  const w = m + 1
  const L = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) L[i * w + j] = ta[i] === tb[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1])
  const out: TextChange[] = []
  let i = 0
  let j = 0
  let pa = a0
  let pb = b0
  let open: { start: number; end: number; bStart: number; bEnd: number } | null = null
  const close = () => {
    if (open) out.push({ start: open.start, end: open.end, insert: after.slice(open.bStart, open.bEnd) })
    open = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && ta[i] === tb[j]) {
      close()
      pa += ta[i++].length
      pb += tb[j++].length
    } else if (j < m && (i === n || L[i * w + j + 1] >= L[(i + 1) * w + j])) {
      open ??= { start: pa, end: pa, bStart: pb, bEnd: pb }
      pb += tb[j++].length
      open.bEnd = pb
    } else {
      open ??= { start: pa, end: pa, bStart: pb, bEnd: pb }
      pa += ta[i++].length
      open.end = pa
    }
  }
  close()
  return out
}

/**
 * Takes a position of the old text to the new one. What was before the change does not move; what was after it
 * shifts. A position inside what was replaced goes to the edge: to the start if `side` is 'start' (the quote
 * begins where the new part begins) or to the end if it is 'end' (the quote ends where the new part ends).
 */
export function mapPosition(pos: number, ch: TextChange, side: 'start' | 'end'): number {
  const delta = ch.insert.length - (ch.end - ch.start)
  if (pos < ch.start) return pos
  if (pos > ch.end) return pos + delta
  if (pos === ch.start && pos === ch.end) return side === 'start' ? pos + ch.insert.length : pos
  if (pos === ch.start) return pos
  if (pos === ch.end) return pos + delta
  return side === 'start' ? ch.start : ch.start + ch.insert.length
}

/** Several edits made segment by segment (in order and without overlapping), applied as a single position function. */
export function mapThrough(changes: TextChange[], pos: number, side: 'start' | 'end'): number {
  // Each change before the position shifts it by how much the text grew or shrank.
  let shift = 0
  for (const ch of changes) {
    if (pos < ch.start) break
    if (pos > ch.end) {
      shift += ch.insert.length - (ch.end - ch.start)
      continue
    }
    return mapPosition(pos, ch, side) + shift
  }
  return pos + shift
}

/** A segment of a text that can be corrected: [start, end) and its content; `timeMs` if it comes from a transcript. */
export interface Segment {
  start: number
  end: number
  text: string
  timeMs?: number
}

/** The paragraphs of a document (each line with text), to correct them one by one without touching the line breaks. */
export function paragraphSegments(text: string): Segment[] {
  const out: Segment[] = []
  for (const m of text.matchAll(/[^\n]+/g)) {
    const body = m[0].replace(/\s+$/, '')
    if (body.trim()) out.push({ start: m.index, end: m.index + body.length, text: body })
  }
  return out
}

/** The changes of correcting each segment (`bodies[i]` replaces `segs[i]`), in positions of the whole text. */
export function segmentChanges(segs: Segment[], bodies: string[]): TextChange[] {
  return segs.flatMap((seg, i) => diffChanges(seg.text, bodies[i]).map((ch) => ({ start: seg.start + ch.start, end: seg.start + ch.end, insert: ch.insert })))
}

/** Applies changes that are sorted and do not overlap. */
export function applyChanges(text: string, changes: TextChange[]): string {
  let out = ''
  let at = 0
  for (const ch of changes) {
    out += text.slice(at, ch.start) + ch.insert
    at = ch.end
  }
  return out + text.slice(at)
}
