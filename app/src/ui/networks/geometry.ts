// Geometry of the network drawing: size of each node from its text, where the arrow touches the edge of the
// node, and the box around the network (to fit it in view and to export it as an image).

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const NODE_H = 48
const MIN_W = 120
const MAX_W = 260
const MAX_CHARS = 30

/** Text shown in the node: trimmed so the node does not grow forever. */
export function nodeText(label: string): string {
  const t = label.replace(/\s+/g, ' ').trim()
  return t.length > MAX_CHARS ? `${t.slice(0, MAX_CHARS - 1)}…` : t
}

/** Approximate width of the node (not measured on screen: that way the drawing and the exported image match). */
export function nodeWidth(label: string, meta = ''): number {
  const chars = Math.max(nodeText(label).length, meta.length * 0.85)
  return Math.round(Math.min(MAX_W, Math.max(MIN_W, chars * 7.6 + 44)))
}

export function center(b: Box): { x: number; y: number } {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 }
}

/** Point where the line from the center of `b` towards `toward` crosses the edge of `b` (plus a margin). */
export function borderPoint(b: Box, toward: { x: number; y: number }, pad = 3): { x: number; y: number } {
  const c = center(b)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  if (!dx && !dy) return c
  const hw = b.w / 2 + pad
  const hh = b.h / 2 + pad
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity)
  return { x: c.x + dx * t, y: c.y + dy * t }
}

/** Ends of the arrow between two nodes, cut at their edges. */
export function edgeEnds(a: Box, b: Box): { x1: number; y1: number; x2: number; y2: number } {
  const p = borderPoint(a, center(b))
  const q = borderPoint(b, center(a))
  return { x1: p.x, y1: p.y, x2: q.x, y2: q.y }
}

/** Box that contains all the nodes, with a margin. */
export function bounds(boxes: Box[], margin = 40): Box {
  if (!boxes.length) return { x: -margin, y: -margin, w: 2 * margin, h: 2 * margin }
  const x1 = Math.min(...boxes.map((b) => b.x)) - margin
  const y1 = Math.min(...boxes.map((b) => b.y)) - margin
  const x2 = Math.max(...boxes.map((b) => b.x + b.w)) + margin
  const y2 = Math.max(...boxes.map((b) => b.y + b.h)) + margin
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
}

/** Zoom and offset so that `content` fits centered in a `w`×`h` view (without enlarging too much). */
export function fit(content: Box, w: number, h: number, maxScale = 1.2): { k: number; tx: number; ty: number } {
  const k = Math.min(maxScale, w / content.w, h / content.h)
  return { k, tx: (w - content.w * k) / 2 - content.x * k, ty: (h - content.h * k) / 2 - content.y * k }
}

/** Zoom around a point of the screen (the point under the cursor stays still). */
export function zoomAt(v: { k: number; tx: number; ty: number }, factor: number, at: { x: number; y: number }, min = 0.2, max = 3) {
  const k = Math.min(max, Math.max(min, v.k * factor))
  const f = k / v.k
  return { k, tx: at.x - (at.x - v.tx) * f, ty: at.y - (at.y - v.ty) * f }
}
