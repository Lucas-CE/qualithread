// Gesture of dragging a rectangle over a PDF page or an image to mark a new region. A short click draws nothing (so
// clicks on existing regions still open their quote); the drag only starts after moving more than a few pixels.
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { tr } from '../../i18n.ts'
import type { Rect } from './pdfRegions.ts'

const THRESHOLD = 5 // px before it counts as a drag
const MIN_SIZE = 6 // px: a smaller rectangle is discarded (shaky click)

type Start = { x: number; y: number; id: number; el: HTMLElement; dragging: boolean }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const rectOf = (ax: number, ay: number, bx: number, by: number): Rect => ({
  left: Math.min(ax, bx),
  top: Math.min(ay, by),
  width: Math.abs(bx - ax),
  height: Math.abs(by - ay),
})

/**
 * Returns the handlers for the container element and the rectangle being drawn (in px of the container). On release it
 * calls onDone with the final rectangle, in px of the container, and with its position in the window (to place the
 * code toolbar). `touch`: a finger draws too.
 */
export function useRegionDraw(onDone: (r: Rect, screen: DOMRect) => void, touch = false) {
  const start = useRef<Start | null>(null)
  const [live, setLive] = useState<Rect | null>(null)

  const point = (s: Start, e: PointerEvent) => {
    const b = s.el.getBoundingClientRect()
    return { x: clamp(e.clientX - b.left, 0, b.width), y: clamp(e.clientY - b.top, 0, b.height), b }
  }

  const handlers = {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      if (e.button !== 0 || (e.pointerType === 'touch' && !touch)) return // a finger scrolls, unless the person asked to mark
      const b = e.currentTarget.getBoundingClientRect()
      start.current = { x: e.clientX - b.left, y: e.clientY - b.top, id: e.pointerId, el: e.currentTarget, dragging: false }
    },
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const s = start.current
      if (!s || e.pointerId !== s.id) return
      const { x, y } = point(s, e)
      if (!s.dragging) {
        if (Math.hypot(x - s.x, y - s.y) < THRESHOLD) return
        s.dragging = true
        s.el.setPointerCapture(e.pointerId)
        window.getSelection()?.removeAllRanges()
      }
      e.preventDefault()
      setLive(rectOf(s.x, s.y, x, y))
    },
    onPointerUp(e: PointerEvent<HTMLElement>) {
      const s = start.current
      start.current = null
      if (!s || e.pointerId !== s.id || !s.dragging) return
      if (s.el.hasPointerCapture(e.pointerId)) s.el.releasePointerCapture(e.pointerId)
      setLive(null)
      const { x, y, b } = point(s, e)
      const r = rectOf(s.x, s.y, x, y)
      if (r.width < MIN_SIZE || r.height < MIN_SIZE) return
      onDone(r, new DOMRect(b.left + r.left, b.top + r.top, r.width, r.height))
    },
    onPointerCancel() {
      start.current = null
      setLive(null)
    },
  }
  return { handlers, live }
}

// ── Edit an existing region ──

export type EditMode = 'move' | 'resize'
/** Handle: edges (n, s, e, w) and corners. */
export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/**
 * Applies the drag (dx, dy in fractions) to the initial rectangle, without leaving the container or going below the
 * minimum.
 */
export function dragRect(start: Rect, mode: EditMode, edge: Edge | undefined, dx: number, dy: number, minW: number, minH: number): Rect {
  if (mode === 'move') {
    return {
      ...start,
      left: Math.min(1 - start.width, Math.max(0, start.left + dx)),
      top: Math.min(1 - start.height, Math.max(0, start.top + dy)),
    }
  }
  let l = start.left
  let t = start.top
  let r = start.left + start.width
  let b = start.top + start.height
  if (edge?.includes('w')) l = Math.min(r - minW, Math.max(0, l + dx))
  if (edge?.includes('e')) r = Math.max(l + minW, Math.min(1, r + dx))
  if (edge?.includes('n')) t = Math.min(b - minH, Math.max(0, t + dy))
  if (edge?.includes('s')) b = Math.max(t + minH, Math.min(1, b + dy))
  return { left: l, top: t, width: r - l, height: b - t }
}


// ── Adjust the active region with the keyboard ──

/** Keyboard help (goes in the region's title and is read by the screen reader). */
export const REGION_KEYS_HINT = tr('Arrows: move · Option/Alt + arrows: resize · Shift: by 10', 'Flechas: mover · Opción/Alt + flechas: cambiar el tamaño · Mayús: de a 10')

/** Arrow → steps in x and y (Shift: 10 steps). */
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

export type RegionNudge = { mode: EditMode; dx: number; dy: number }

/**
 * What a key does to the active region: the arrows move it and, with Option/Alt, change its size from the bottom right
 * corner (right and down enlarge it; left and up shrink it). Shift multiplies by 10. Null if the key does not adjust
 * (or comes with ⌘/Ctrl, which are app shortcuts).
 */
export function regionNudge(key: string, mods: { shift?: boolean; alt?: boolean; meta?: boolean; ctrl?: boolean }): RegionNudge | null {
  const dir = ARROWS[key]
  if (!dir || mods.meta || mods.ctrl) return null
  const n = mods.shift ? 10 : 1
  return { mode: mods.alt ? 'resize' : 'move', dx: dir[0] * n, dy: dir[1] * n }
}

/**
 * Size of a step, as a fraction of the container: one unit of the region (a PDF point, an image pixel) or, if that
 * looks smaller than a screen pixel, as many whole units as needed for the step to be noticeable.
 */
export function stepFrac(unitFrac: number, containerPx: number): number {
  if (!(unitFrac > 0) || !(containerPx > 0)) return 0
  return Math.ceil(1 / containerPx / unitFrac - 1e-9) * unitFrac
}

/**
 * Applies a keyboard adjustment (in steps) to the rectangle, without leaving the container or going below the minimum.
 */
export function nudgeRect(r: Rect, n: RegionNudge, step: { x: number; y: number }, min: { w: number; h: number }): Rect {
  return dragRect(r, n.mode, 'se', n.dx * step.x, n.dy * step.y, min.w, min.h)
}

// ── New region with the keyboard ──

/** Key that starts a new region without the mouse (N for “new”). */
export const NEW_REGION_KEY = 'n'

/** Keyboard help for the new region (goes in its title and is read by the screen reader). */
export const DRAFT_KEYS_HINT = tr(`${REGION_KEYS_HINT} · Enter: code · Esc: discard`, `${REGION_KEYS_HINT} · Enter: codificar · Esc: descartar`)

/**
 * Does this key start a new region? N alone (without ⌘, Ctrl or Option) and outside a text field, where someone is
 * typing.
 */
export function isNewRegionKey(e: { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean }, target?: { isContentEditable?: boolean; tagName?: string } | null): boolean {
  if (e.key.toLowerCase() !== NEW_REGION_KEY || e.metaKey || e.ctrlKey || e.altKey) return false
  return !(target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName ?? '')))
}

/** What a key does to the new region, besides the arrows: Enter codes it and Esc discards it. */
export function draftAction(key: string): 'code' | 'discard' | null {
  return key === 'Enter' ? 'code' : key === 'Escape' ? 'discard' : null
}

/** Size of the new region: fraction of the visible part, bounded between a minimum and a maximum in screen px. */
export const NEW_REGION_SIZE = { frac: { w: 1 / 3, h: 1 / 5 }, min: { w: 48, h: 32 }, max: { w: 240, h: 160 } }

/**
 * Initial rectangle (in fractions of the container) of a new region made with the keyboard: centered in the visible
 * part of the container (`visible`, in px of the container; it can go outside it, or not exist if nothing is visible)
 * and of a size that is comfortable to see and adjust (a third of the width and a fifth of the height of the visible
 * part, bounded in px), never larger than the container or outside it. Null if the container has no size.
 */
export function newRegionRect(box: { width: number; height: number }, visible: Rect | null, size = NEW_REGION_SIZE): Rect | null {
  const { width: W, height: H } = box
  if (!(W > 0) || !(H > 0)) return null
  // The visible part, clipped to the container; if nothing is visible, the whole container.
  let v: Rect = { left: 0, top: 0, width: W, height: H }
  if (visible) {
    const l = clamp(visible.left, 0, W)
    const t = clamp(visible.top, 0, H)
    const r = clamp(visible.left + visible.width, 0, W)
    const b = clamp(visible.top + visible.height, 0, H)
    if (r > l && b > t) v = { left: l, top: t, width: r - l, height: b - t }
  }
  const w = Math.min(W, clamp(v.width * size.frac.w, size.min.w, size.max.w))
  const h = Math.min(H, clamp(v.height * size.frac.h, size.min.h, size.max.h))
  const left = clamp(v.left + v.width / 2 - w / 2, 0, W - w)
  const top = clamp(v.top + v.height / 2 - h / 2, 0, H - h)
  return { left: left / W, top: top / H, width: w / W, height: h / H }
}

/**
 * Part of `el` that is visible on screen (in px of `el`): its rectangle clipped by the window and by each container
 * around it with its own scrolling. Null if nothing is visible.
 */
export function visiblePart(el: HTMLElement): Rect | null {
  const own = el.getBoundingClientRect()
  let l = Math.max(own.left, 0)
  let t = Math.max(own.top, 0)
  let r = Math.min(own.right, window.innerWidth)
  let b = Math.min(own.bottom, window.innerHeight)
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p)
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
    const c = p.getBoundingClientRect()
    l = Math.max(l, c.left)
    t = Math.max(t, c.top)
    r = Math.min(r, c.right)
    b = Math.min(b, c.bottom)
  }
  if (r <= l || b <= t) return null
  return { left: l - own.left, top: t - own.top, width: r - l, height: b - t }
}

/** Listens for the new region key in the whole window while `enabled` (the document is a PDF or an image). */
export function useNewRegionKey(onKey: () => void, enabled: boolean) {
  const latest = useRef(onKey)
  useEffect(() => {
    latest.current = onKey
  })
  useEffect(() => {
    if (!enabled) return
    const handler = (e: KeyboardEvent) => {
      if (e.repeat || !isNewRegionKey(e, e.target as HTMLElement | null)) return
      e.preventDefault()
      latest.current()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [enabled])
}
