import { afterEach, describe, expect, it, vi } from 'vitest'
import { dragSpan, MIN_SPAN_MS, nextEdge, reachedEnd, spanNudge, NUDGE_BIG_MS, NUDGE_MS } from './avTimeline.ts'
import { KeyBurst } from './keyBurst.ts'
import { draftAction, isNewRegionKey, newRegionRect, NEW_REGION_SIZE, nudgeRect, regionNudge, stepFrac } from './regionDraw.ts'

describe('regions with the keyboard', () => {
  it('the arrows move, Option/Alt changes the size and Shift takes steps of 10', () => {
    expect(regionNudge('ArrowRight', {})).toEqual({ mode: 'move', dx: 1, dy: 0 })
    expect(regionNudge('ArrowUp', { shift: true })).toEqual({ mode: 'move', dx: 0, dy: -10 })
    expect(regionNudge('ArrowLeft', { alt: true })).toEqual({ mode: 'resize', dx: -1, dy: 0 })
    expect(regionNudge('ArrowDown', { alt: true, shift: true })).toEqual({ mode: 'resize', dx: 0, dy: 10 })
    // ⌘ and Ctrl are left for the app's shortcuts; other keys do not adjust
    expect(regionNudge('ArrowLeft', { meta: true })).toBeNull()
    expect(regionNudge('ArrowLeft', { ctrl: true })).toBeNull()
    expect(regionNudge('z', {})).toBeNull()
  })

  it('the step is one unit (point or pixel) or as many as needed to be visible on screen', () => {
    // 612 pt PDF at 918 px (scale 1.5): one point is already visible, the step is one point
    expect(stepFrac(1.5 / 918, 918)).toBeCloseTo(1 / 612)
    // 4000 px image shown at 800 px: one screen pixel is 5 image pixels
    expect(stepFrac(1 / 4000, 800) * 4000).toBeCloseTo(5)
    // small image enlarged: one image pixel
    expect(stepFrac(1 / 200, 800) * 200).toBeCloseTo(1)
    expect(stepFrac(0, 800)).toBe(0)
  })

  it('does not take the region out of the container or shrink it below the minimum', () => {
    const r = { left: 0.5, top: 0.5, width: 0.2, height: 0.2 }
    const step = { x: 0.01, y: 0.01 }
    const min = { w: 0.05, h: 0.05 }
    const moved = nudgeRect(r, { mode: 'move', dx: 10, dy: -10 }, step, min)
    expect(moved.left).toBeCloseTo(0.6)
    expect(moved.top).toBeCloseTo(0.4)
    expect(moved.width).toBeCloseTo(0.2)
    // against the right/bottom edge: it stays against it, at the same size
    const far = nudgeRect(r, { mode: 'move', dx: 1000, dy: 1000 }, step, min)
    expect(far.left).toBeCloseTo(0.8)
    expect(far.top).toBeCloseTo(0.8)
    expect(far.width).toBeCloseTo(0.2)
    // the size changes from the bottom right corner: the top left edge does not move
    const grown = nudgeRect(r, { mode: 'resize', dx: 10, dy: 5 }, step, min)
    expect(grown).toMatchObject({ left: 0.5, top: 0.5 })
    expect(grown.width).toBeCloseTo(0.3)
    expect(grown.height).toBeCloseTo(0.25)
    const tooBig = nudgeRect(r, { mode: 'resize', dx: 1000, dy: 0 }, step, min)
    expect(tooBig.left + tooBig.width).toBeCloseTo(1)
    const tiny = nudgeRect(r, { mode: 'resize', dx: -1000, dy: -1000 }, step, min)
    expect(tiny.width).toBeCloseTo(0.05)
    expect(tiny.height).toBeCloseTo(0.05)
  })
})

describe('new region with the keyboard (N key)', () => {
  const px = (r: { left: number; top: number; width: number; height: number }, W: number, H: number) => ({
    left: r.left * W,
    top: r.top * H,
    width: r.width * W,
    height: r.height * H,
  })

  it('N alone, outside a text field, starts a region; ⌘N, Ctrl+N and Option+N do not', () => {
    expect(isNewRegionKey({ key: 'n' })).toBe(true)
    expect(isNewRegionKey({ key: 'N' })).toBe(true) // with Shift or Caps Lock
    expect(isNewRegionKey({ key: 'n', metaKey: true })).toBe(false)
    expect(isNewRegionKey({ key: 'n', ctrlKey: true })).toBe(false)
    expect(isNewRegionKey({ key: 'n', altKey: true })).toBe(false)
    expect(isNewRegionKey({ key: 'm' })).toBe(false)
    expect(isNewRegionKey({ key: 'n' }, { tagName: 'INPUT' })).toBe(false)
    expect(isNewRegionKey({ key: 'n' }, { tagName: 'TEXTAREA' })).toBe(false)
    expect(isNewRegionKey({ key: 'n' }, { tagName: 'DIV', isContentEditable: true })).toBe(false)
    expect(isNewRegionKey({ key: 'n' }, { tagName: 'BUTTON' })).toBe(true)
  })

  it('Enter codes it, Esc discards it and the other keys do nothing', () => {
    expect(draftAction('Enter')).toBe('code')
    expect(draftAction('Escape')).toBe('discard')
    expect(draftAction('ArrowLeft')).toBeNull()
    expect(draftAction('n')).toBeNull()
  })

  it('appears centered in the visible part, a third of its width and a fifth of its height', () => {
    // 600 × 800 px page of which the strip from 300 to 700 px is visible
    const r = px(newRegionRect({ width: 600, height: 800 }, { left: 0, top: 300, width: 600, height: 400 })!, 600, 800)
    expect(r.width).toBeCloseTo(200)
    expect(r.height).toBeCloseTo(80)
    expect(r.left + r.width / 2).toBeCloseTo(300)
    expect(r.top + r.height / 2).toBeCloseTo(500)
  })

  it('the size is limited in screen px', () => {
    const big = px(newRegionRect({ width: 3000, height: 4000 }, { left: 0, top: 0, width: 3000, height: 4000 })!, 3000, 4000)
    expect(big.width).toBeCloseTo(NEW_REGION_SIZE.max.w)
    expect(big.height).toBeCloseTo(NEW_REGION_SIZE.max.h)
    const small = px(newRegionRect({ width: 600, height: 800 }, { left: 0, top: 0, width: 90, height: 60 })!, 600, 800)
    expect(small.width).toBeCloseTo(NEW_REGION_SIZE.min.w)
    expect(small.height).toBeCloseTo(NEW_REGION_SIZE.min.h)
    // a container smaller than the minimum: the region is the whole container, without going outside it
    expect(newRegionRect({ width: 30, height: 20 }, null)).toEqual({ left: 0, top: 0, width: 1, height: 1 })
  })

  it('never leaves the container even if the visible part goes outside it or does not exist', () => {
    // only one corner is visible (the visible part goes past the top and the left)
    const corner = newRegionRect({ width: 600, height: 800 }, { left: -500, top: -700, width: 520, height: 720 })!
    expect(corner.left).toBeGreaterThanOrEqual(0)
    expect(corner.top).toBeGreaterThanOrEqual(0)
    expect(corner.left + corner.width).toBeLessThanOrEqual(1)
    expect(corner.top + corner.height).toBeLessThanOrEqual(1)
    // nothing is visible: in the center of the container
    const none = px(newRegionRect({ width: 600, height: 800 }, { left: 0, top: 900, width: 600, height: 100 })!, 600, 800)
    expect(none.left + none.width / 2).toBeCloseTo(300)
    expect(none.top + none.height / 2).toBeCloseTo(400)
    expect(newRegionRect({ width: 0, height: 800 }, null)).toBeNull()
  })

  it('Enter in the middle of a burst takes what was adjusted and does not save it separately (a single step: create the quote)', () => {
    vi.useFakeTimers()
    const saved: number[] = []
    const b = new KeyBurst<number>(() => {}, (v) => saved.push(v), 400)
    b.push(1)
    b.push(2)
    const now = b.current ?? 0
    b.cancel()
    vi.advanceTimersByTime(1000)
    expect(now).toBe(2)
    expect(saved).toEqual([])
    vi.useRealTimers()
  })
})

describe('segments with the keyboard', () => {
  const D = 26_000
  it('← → move what is selected; Shift takes steps of 1 s; Option moves the end', () => {
    expect(spanNudge('ArrowRight', 'move', {})).toEqual({ mode: 'move', deltaMs: NUDGE_MS })
    expect(spanNudge('ArrowLeft', 'move', { shift: true })).toEqual({ mode: 'move', deltaMs: -NUDGE_BIG_MS })
    expect(spanNudge('ArrowLeft', 'begin', {})).toEqual({ mode: 'begin', deltaMs: -NUDGE_MS })
    expect(spanNudge('ArrowRight', 'move', { alt: true })).toEqual({ mode: 'end', deltaMs: NUDGE_MS })
    expect(spanNudge('ArrowUp', 'move', {})).toBeNull()
    expect(spanNudge('ArrowLeft', 'move', { meta: true })).toBeNull()
    expect(spanNudge('ArrowLeft', 'move', { ctrl: true })).toBeNull()
  })

  it('[ selects the start, ] the end, and repeating goes back to the whole segment', () => {
    expect(nextEdge('move', '[')).toBe('begin')
    expect(nextEdge('begin', '[')).toBe('move')
    expect(nextEdge('begin', ']')).toBe('end')
    expect(nextEdge('end', ']')).toBe('move')
    // Spanish keyboards: the physical bracket key
    expect(nextEdge('move', '`', 'BracketLeft')).toBe('begin')
    expect(nextEdge('move', '+', 'BracketRight')).toBe('end')
    expect(nextEdge('move', 'a', 'KeyA')).toBeNull()
  })

  it('the steps respect the minimum length and the edges of the file', () => {
    const s = { beginMs: 1_000, endMs: 2_000 }
    let x = s
    for (let i = 0; i < 30; i++) x = dragSpan(x, 'move', -NUDGE_MS, D)
    expect(x).toEqual({ beginMs: 0, endMs: 1_000 })
    x = s
    for (let i = 0; i < 10; i++) x = dragSpan(x, 'end', -NUDGE_MS, D)
    expect(x.endMs - x.beginMs).toBe(MIN_SPAN_MS)
    x = { beginMs: 25_000, endMs: 25_800 }
    for (let i = 0; i < 5; i++) x = dragSpan(x, 'move', NUDGE_BIG_MS, D)
    expect(x).toEqual({ beginMs: 25_200, endMs: D })
  })

  it('play only the quote: it stops when it reaches its end', () => {
    expect(reachedEnd(4_000, 5_000)).toBe(false)
    expect(reachedEnd(4_990, 5_000)).toBe(true)
    expect(reachedEnd(5_300, 5_000)).toBe(true)
    expect(reachedEnd(5_300, null)).toBe(false)
  })
})

describe('bursts of keys: a single undo step', () => {
  afterEach(() => vi.useRealTimers())

  it('shows each adjustment and saves only the last one, after a pause', () => {
    vi.useFakeTimers()
    const shown: (number | null)[] = []
    const saved: number[] = []
    const b = new KeyBurst<number>((v) => shown.push(v), (v) => saved.push(v), 400)
    b.push(1)
    vi.advanceTimersByTime(300)
    b.push(2)
    vi.advanceTimersByTime(300)
    b.push(3)
    expect(saved).toEqual([])
    expect(b.current).toBe(3)
    vi.advanceTimersByTime(400)
    expect(saved).toEqual([3])
    expect(shown).toEqual([1, 2, 3, null])
    expect(b.current).toBeNull()
    // another burst is another step
    b.push(7)
    vi.advanceTimersByTime(400)
    expect(saved).toEqual([3, 7])
  })

  it('is saved earlier if asked (another key, losing the focus) and Esc discards it', () => {
    vi.useFakeTimers()
    const saved: number[] = []
    const b = new KeyBurst<number>(() => {}, (v) => saved.push(v), 400)
    b.push(5)
    b.flush()
    expect(saved).toEqual([5])
    b.flush() // without a burst it saves nothing
    expect(saved).toEqual([5])
    b.push(6)
    expect(b.cancel()).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(saved).toEqual([5])
    expect(b.cancel()).toBe(false)
  })

  it('uses the most recent version of what to do when saving', () => {
    vi.useFakeTimers()
    const a: number[] = []
    const z: number[] = []
    const b = new KeyBurst<number>(() => {}, (v) => a.push(v), 400)
    b.push(1)
    b.onCommit((v) => z.push(v))
    vi.advanceTimersByTime(400)
    expect(a).toEqual([])
    expect(z).toEqual([1])
  })
})
