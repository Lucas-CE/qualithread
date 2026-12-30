// Layout of the code margin: each quote is a vertical bar level with its text, in the first free lane, with its label
// next to it. Labels are pushed down so they do not cover each other.

export interface MarginBox {
  key: string
  /** pixels from the top edge of the text */
  top: number
  bottom: number
  /** height of the label (one line per code); if missing, the one in the call */
  labelHeight?: number
}

export interface PlacedBox extends MarginBox {
  /** lane of the bar (0 = the closest to the text) */
  lane: number
  /** where the label goes (it can move down if the previous one covers it) */
  labelTop: number
}

/** Minimum gap between two bars in the same lane. */
const BAR_GAP = 3

export function layoutMargin(boxes: MarginBox[], labelHeight: number, labelGap = 2): { placed: PlacedBox[]; lanes: number } {
  // First the ones that start earlier; with the same start, the longest (so it wraps the short ones from outside).
  const sorted = [...boxes].sort((a, b) => a.top - b.top || b.bottom - a.bottom || a.key.localeCompare(b.key))
  const laneEnds: number[] = []
  let labelEnd = -Infinity
  const placed: PlacedBox[] = []
  for (const b of sorted) {
    let lane = laneEnds.findIndex((end) => end + BAR_GAP <= b.top)
    if (lane === -1) lane = laneEnds.length
    laneEnds[lane] = Math.max(b.bottom, b.top + 1)
    const labelTop = Math.max(b.top, labelEnd + labelGap)
    labelEnd = labelTop + (b.labelHeight ?? labelHeight)
    placed.push({ ...b, lane, labelTop })
  }
  return { placed, lanes: laneEnds.length }
}
