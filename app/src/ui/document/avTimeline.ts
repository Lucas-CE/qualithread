// Math for the audio and video timeline: pixels ↔ milliseconds, segments that never leave the file or go below the
// minimum length, lanes for overlapping segments and axis ticks.

export interface Span {
  beginMs: number
  endMs: number
}
/** Segment being marked: with a start, an end or both. */
export type PendingSpan = Partial<Span>

/** Minimum length of a segment: anything shorter cannot really be heard (and a shaky click does not create quotes). */
export const MIN_SPAN_MS = 500

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Millisecond that corresponds to `x` pixels from the left edge of a line `width` pixels wide. */
export function pxToMs(x: number, width: number, durationMs: number): number {
  if (width <= 0 || durationMs <= 0) return 0
  return Math.round(clamp(x / width, 0, 1) * durationMs)
}

/** Fraction (0–1) of the line where `ms` falls. */
export function msToFrac(ms: number, durationMs: number): number {
  return durationMs > 0 ? clamp(ms / durationMs, 0, 1) : 0
}

/**
 * Segment between two times in any order, inside the file and at least `minMs` long (if it is shorter it is extended
 * forward, or backward if it is already at the end). Null if the whole file is shorter than that.
 */
export function spanFrom(a: number, b: number, durationMs: number, minMs = MIN_SPAN_MS): Span | null {
  if (durationMs < minMs) return null
  let lo = Math.round(clamp(Math.min(a, b), 0, durationMs))
  let hi = Math.round(clamp(Math.max(a, b), 0, durationMs))
  if (hi - lo < minMs) {
    hi = lo + minMs
    if (hi > durationMs) {
      hi = durationMs
      lo = hi - minMs
    }
  }
  return { beginMs: lo, endMs: hi }
}

export type DragMode = 'begin' | 'end' | 'move'

/**
 * Drags the start, the end or the whole segment by `deltaMs`, without leaving the file or going below the minimum
 * length.
 */
export function dragSpan(s: Span, mode: DragMode, deltaMs: number, durationMs: number, minMs = MIN_SPAN_MS): Span {
  const d = Math.round(deltaMs)
  if (mode === 'begin') return { beginMs: clamp(s.beginMs + d, 0, Math.max(0, s.endMs - minMs)), endMs: s.endMs }
  if (mode === 'end') return { beginMs: s.beginMs, endMs: clamp(s.endMs + d, Math.min(durationMs, s.beginMs + minMs), durationMs) }
  const len = s.endMs - s.beginMs
  const beginMs = clamp(s.beginMs + d, 0, Math.max(0, durationMs - len))
  return { beginMs, endMs: beginMs + len }
}

/**
 * Marks the start or the end of the pending segment at `ms`. If the new mark leaves the segment reversed or shorter
 * than the minimum, the other one is discarded (it starts over from the mark just placed).
 */
export function markPending(p: PendingSpan | null, which: 'begin' | 'end', ms: number, minMs = MIN_SPAN_MS): PendingSpan {
  const at = Math.max(0, Math.round(ms))
  if (which === 'begin') return p?.endMs !== undefined && p.endMs - at >= minMs ? { beginMs: at, endMs: p.endMs } : { beginMs: at }
  return p?.beginMs !== undefined && at - p.beginMs >= minMs ? { beginMs: p.beginMs, endMs: at } : { endMs: at }
}

export function isComplete(p: PendingSpan | null): p is Span {
  return p?.beginMs !== undefined && p.endMs !== undefined
}

/**
 * Lane of each segment (in the order received) so that overlapping ones do not cover each other; at most `max` lanes.
 */
export function assignLanes(spans: Span[], max = 4): number[] {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].beginMs - spans[b].beginMs || spans[b].endMs - spans[a].endMs)
  const ends: number[] = []
  const out = new Array<number>(spans.length).fill(0)
  for (const i of order) {
    let lane = ends.findIndex((e) => e <= spans[i].beginMs)
    if (lane < 0) lane = ends.length < max ? ends.length : ends.indexOf(Math.min(...ends))
    ends[lane] = Math.max(ends[lane] ?? 0, spans[i].endMs)
    out[i] = lane
  }
  return out
}

const STEPS_S = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

/** Axis ticks (in ms) at least `minGapPx` pixels apart, at round steps (1 s, 5 s, 1 min…). */
export function ticks(durationMs: number, widthPx: number, minGapPx = 64): number[] {
  if (durationMs <= 0 || widthPx <= 0) return []
  const most = Math.max(1, Math.floor(widthPx / minGapPx))
  const step = (STEPS_S.find((s) => durationMs / (s * 1000) <= most) ?? Math.ceil(durationMs / 1000 / most / 3600) * 3600) * 1000
  const out: number[] = []
  for (let t = 0; t <= durationMs; t += step) out.push(t)
  return out
}

/** Rectangle in the window of a segment drawn on the line (to position the code toolbar). */
export function spanRect(track: HTMLElement, s: Span, durationMs: number): { top: number; left: number; bottom: number; right: number } {
  const b = track.getBoundingClientRect()
  return { top: b.top, bottom: b.bottom, left: b.left + msToFrac(s.beginMs, durationMs) * b.width, right: b.left + msToFrac(s.endMs, durationMs) * b.width }
}

// ── Adjust the selected segment with the keyboard ──

/** Step of the arrow keys on a segment, and with Shift. */
export const NUDGE_MS = 100
export const NUDGE_BIG_MS = 1000

export type SpanNudge = { mode: DragMode; deltaMs: number }

/**
 * What a key does to the selected segment. ← and → move whatever is selected for the keyboard (`edge`: the whole
 * segment, its start or its end) by 100 ms, or by 1 s with Shift. Option/Alt + ← → always move the end (as in regions,
 * Option changes the size from the end). Null if it is not an adjusting arrow or it comes with ⌘/Ctrl.
 */
export function spanNudge(key: string, edge: DragMode, mods: { shift?: boolean; alt?: boolean; meta?: boolean; ctrl?: boolean }): SpanNudge | null {
  if ((key !== 'ArrowLeft' && key !== 'ArrowRight') || mods.meta || mods.ctrl) return null
  const step = mods.shift ? NUDGE_BIG_MS : NUDGE_MS
  return { mode: mods.alt ? 'end' : edge, deltaMs: key === 'ArrowLeft' ? -step : step }
}

/**
 * `[` selects the start and `]` the end for the arrow keys; pressing the same key again goes back to the whole
 * segment. It also accepts the physical bracket keys (on Spanish keyboards they type something else). Null if it is
 * neither.
 */
export function nextEdge(current: DragMode, key: string, code?: string): DragMode | null {
  const pick: DragMode | null = key === '[' || code === 'BracketLeft' ? 'begin' : key === ']' || code === 'BracketRight' ? 'end' : null
  if (!pick) return null
  return pick === current ? 'move' : pick
}

/**
 * Should playback stop? When playing a quote it stops at its end (with a margin of a few ms, because the player's
 * clock moves in jumps).
 */
export function reachedEnd(nowMs: number, endMs: number | null, leadMs = 20): boolean {
  return endMs !== null && nowMs >= endMs - leadMs
}
