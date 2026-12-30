// Quotes by their place in the document: same anchor and reading order.

import type { Selection } from './model.ts'

/** Equal for quotes with exactly the same anchor (NVivo exports one per code). */
export const anchorKey = (s: Selection) => JSON.stringify(s.anchor)

const place = (s: Selection) => {
  const a = s.anchor
  if (a.kind === 'whole') return -1
  if (a.kind === 'text') return a.start
  // In audio and video, segment quotes and transcript quotes are sorted together by time.
  if (a.kind === 'transcript') return a.beginMs ?? a.start
  if (a.kind === 'av') return a.beginMs
  if (a.kind === 'pdf') return a.page * 1e6 - a.y1
  if (a.kind === 'picture') return a.y1 * 1e4 + a.x1
  return 0
}

/** First those of the whole document, then by position in the text, page, time or place in the image. */
export const inReadingOrder = (sels: Selection[]): Selection[] => [...sels].sort((a, b) => place(a) - place(b))
