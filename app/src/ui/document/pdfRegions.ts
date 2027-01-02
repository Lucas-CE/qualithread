// Where to draw a region quote (PDFSelection) on the page that pdf.js shows.
//
// REFI-QDA 1.5 § 10.3: regions are in PDF points "from the bottom left of the MediaBox", with the page counted from 0.
// pdf.js converts from the PDF's user space to screen pixels (rotating if the page has /Rotate and flipping the Y
// axis), so it is enough to add the origin of the page box.
import { locale } from '../../i18n.ts'
import type { Anchor } from '../../qdpx/model.ts'

export type PdfAnchor = Extract<Anchor, { kind: 'pdf' }>

/** What is used from the pdf.js PageViewport (so it can be tested without a browser). */
export interface ViewportLike {
  convertToViewportPoint(x: number, y: number): number[]
}

export type Rect = { left: number; top: number; width: number; height: number }

/**
 * Rectangle in viewport pixels. `view` is pdf.js's `page.view`: the visible box of the page in user space ([x0, y0,
 * x1, y1]). Its origin is that of the MediaBox unless the PDF has a different CropBox (rare).
 */
export function regionRect(a: PdfAnchor, viewport: ViewportLike, view: number[]): Rect {
  const [ox, oy] = view
  // Pages rotate in steps of 90°: two opposite corners are enough for the rectangle on screen.
  const [x1, y1] = viewport.convertToViewportPoint(a.x1 + ox, a.y1 + oy)
  const [x2, y2] = viewport.convertToViewportPoint(a.x2 + ox, a.y2 + oy)
  return { left: Math.min(x1, x2), top: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) }
}

/** The way back also needs to convert from pixels to PDF points. */
export interface ViewportInverse {
  convertToPdfPoint(x: number, y: number): number[]
}

/**
 * The inverse of regionRect: a rectangle drawn on screen (viewport px) becomes a REFI-QDA region, in whole points (the
 * XSD asks for integers) rounded outward so as not to shrink what was marked. x1,y1 is the bottom left corner and
 * x2,y2 the top right one, as in the example in the specification.
 */
export function anchorFromRect(r: Rect, page: number, viewport: ViewportInverse, view: number[], rounding: 'out' | 'nearest' = 'out'): PdfAnchor {
  const [ox, oy] = view
  const [ax, ay] = viewport.convertToPdfPoint(r.left, r.top)
  const [bx, by] = viewport.convertToPdfPoint(r.left + r.width, r.top + r.height)
  // When drawing it rounds outward (do not shrink what was marked); when editing, to the nearest (do not grow with
  // each adjustment).
  const lo = rounding === 'out' ? Math.floor : Math.round
  const hi = rounding === 'out' ? Math.ceil : Math.round
  return {
    kind: 'pdf',
    page,
    x1: lo(Math.min(ax, bx) - ox),
    y1: lo(Math.min(ay, by) - oy),
    x2: hi(Math.max(ax, bx) - ox),
    y2: hi(Math.max(ay, by) - oy),
  }
}

/** Same size as `from`, at the position of `to`: when moving a region, rounding must not change its size. */
export function keepSize<T extends { x1: number; y1: number; x2: number; y2: number }>(from: T, to: T): T {
  return { ...to, x2: to.x1 + (from.x2 - from.x1), y2: to.y1 + (from.y2 - from.y1) }
}

/** Text item from pdf.js (getTextContent): transform in user space, width and height in points. */
export interface PdfTextItem {
  str: string
  transform: number[]
  width: number
  height: number
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

// Helvetica widths (standard AFM, thousandths of an em) for characters 32–126. They serve as relative weights to
// estimate where each letter falls within a run: much better than assuming letters of equal width.
export const HELVETICA_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556,
  556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
/**
 * Relative width of a character (accented ones measure the same as their base letter; the rest, like an average
 * letter).
 */
export function charWeight(c: string): number {
  const base = c.normalize('NFD')[0] ?? c
  return HELVETICA_WIDTHS[base.charCodeAt(0) - 32] ?? 556
}

/**
 * PDF text that falls inside a region, to name the quote and for In vivo. pdf.js gives the text in runs (not by
 * letter), so the position of each letter is estimated by splitting the width of the run according to the typical
 * width of each letter; a word cut at the edge is included if at least half of its letters are inside.
 */
export function textInRegion(items: PdfTextItem[], a: PdfAnchor, view: number[]): string {
  const [ox, oy] = view
  const rx1 = a.x1 + ox
  const rx2 = a.x2 + ox
  const ry1 = a.y1 + oy
  const ry2 = a.y2 + oy
  const hits: Hit[] = []
  /** text of the page with where it starts and ends, to know whether a line goes on outside the region */
  const line = items.filter((it) => it.str.trim()).map((it) => ({ x1: it.transform[4], x2: it.transform[4] + it.width, y: it.transform[5], h: it.height }))
  for (const it of items) {
    if (!it.str.trim()) continue
    const [ta, tb, tc, td, e, f] = it.transform
    if (Math.abs(tb) > 1e-6 || Math.abs(tc) > 1e-6 || ta <= 0 || td <= 0) {
      // Rotated or mirrored text: it is included whole if its origin falls inside.
      if (e >= rx1 && e <= rx2 && f >= ry1 && f <= ry2) hits.push({ x: e, y: f, text: it.str, before: false, after: false })
      continue
    }
    const mid = f + it.height * 0.35 // center of the lowercase letters
    if (mid < ry1 || mid > ry2) continue
    const chars = [...it.str]
    const weights = chars.map(charWeight)
    const unit = it.width / weights.reduce((x, y) => x + y, 0)
    const starts: number[] = []
    let acc = e
    for (const w of weights) {
      starts.push(acc)
      acc += w * unit
    }
    const inside = chars.map((_, i) => {
      const cx = starts[i] + (weights[i] * unit) / 2
      return cx >= rx1 && cx <= rx2
    })
    let i0 = inside.indexOf(true)
    if (i0 < 0) continue
    let i1 = inside.lastIndexOf(true) + 1
    // Edges that cut a word: complete it or leave it out depending on how much of it is inside.
    const fixEdge = (at: number, dir: -1 | 1): number => {
      const inner = dir === -1 ? at : at - 1 // letter on this side of the edge
      const outer = dir === -1 ? at - 1 : at
      if (!isWordChar(chars[inner]) || !isWordChar(chars[outer])) return at
      let s = inner
      while (isWordChar(chars[s + dir])) s += dir
      let t = inner
      while (isWordChar(chars[t - dir])) t -= dir
      const [w0, w1] = dir === -1 ? [s, t] : [t, s]
      const inCount = inside.slice(w0, w1 + 1).filter(Boolean).length
      const keep = inCount * 2 >= w1 - w0 + 1
      return dir === -1 ? (keep ? w0 : w1 + 1) : keep ? w1 + 1 : w0
    }
    i0 = fixEdge(i0, -1)
    i1 = fixEdge(i1, 1)
    const text = chars.slice(i0, i1).join('').trim()
    if (!text) continue
    // A piece of the same line counts if it is next to it, not if it is another column.
    const beside = (gap: (o: (typeof line)[number]) => number) => line.some((o) => Math.abs(o.y - f) <= 2 && gap(o) > -1 && gap(o) < it.height)
    hits.push({
      x: starts[i0] ?? e,
      y: f,
      text,
      before: chars.slice(0, i0).some(isWordChar) || (i0 === 0 && beside((o) => e - o.x2)),
      after: chars.slice(i1).some(isWordChar) || (i1 === chars.length && beside((o) => o.x1 - (e + it.width))),
    })
  }
  // Reading order: top to bottom and left to right.
  hits.sort((p, q) => (Math.abs(p.y - q.y) > 2 ? q.y - p.y : p.x - q.x))
  // Where the region leaves out the end of a line (or the beginning of the next one) nobody said those words together.
  return hits
    .map((h, i) => {
      const last = hits[i - 1]
      return last && Math.abs(last.y - h.y) > 2 && (last.after || h.before) ? `${CUT} ${h.text}` : h.text
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** What is missing in the middle of a quote. */
const CUT = '[…]'
interface Hit {
  x: number
  y: number
  text: string
  /** the line goes on outside the region, to the left or to the right */
  before: boolean
  after: boolean
}

const looseText = (t: string) => t.toLocaleLowerCase(locale).replace(/[^\p{L}\p{N}]+/gu, '')

/**
 * Is the quote named after the text it covers? Ignoring punctuation, case and spaces, and accepting names shortened
 * with “…” (ATLAS.ti and this app shorten long names). If so, when the region moves the name should follow the text;
 * if someone renamed it by hand, it should not.
 */
export function namedAfterText(name: string, text: string): boolean {
  const cut = name.trimEnd().endsWith('…')
  const n = looseText(cut ? name.trimEnd().slice(0, -1) : name)
  const t = looseText(text)
  return n.length > 0 && (n === t || (cut && t.startsWith(n)))
}
