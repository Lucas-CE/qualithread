import { describe, expect, it } from 'vitest'
import { assignLanes, dragSpan, isComplete, markPending, MIN_SPAN_MS, msToFrac, pxToMs, spanFrom, ticks } from './avTimeline.ts'

const D = 26_000 // test audio: 26 s

describe('audio and video timeline', () => {
  it('converts pixels to milliseconds and back, without going past the file', () => {
    expect(pxToMs(0, 520, D)).toBe(0)
    expect(pxToMs(260, 520, D)).toBe(13_000)
    expect(pxToMs(520, 520, D)).toBe(D)
    expect(pxToMs(-30, 520, D)).toBe(0)
    expect(pxToMs(900, 520, D)).toBe(D)
    expect(pxToMs(100, 0, D)).toBe(0)
    expect(msToFrac(6500, D)).toBe(0.25)
    expect(msToFrac(-1, D)).toBe(0)
    expect(msToFrac(99_000, D)).toBe(1)
    expect(msToFrac(10, 0)).toBe(0)
  })

  it('builds a segment in any order, clipped to the file and with a minimum length', () => {
    expect(spanFrom(12_000, 5000, D)).toEqual({ beginMs: 5000, endMs: 12_000 })
    expect(spanFrom(-500, 3000.4, D)).toEqual({ beginMs: 0, endMs: 3000 })
    expect(spanFrom(20_000, 40_000, D)).toEqual({ beginMs: 20_000, endMs: D })
    // too short: it is extended forward, or backward if it is at the end
    expect(spanFrom(5000, 5100, D)).toEqual({ beginMs: 5000, endMs: 5000 + MIN_SPAN_MS })
    expect(spanFrom(25_900, 26_000, D)).toEqual({ beginMs: D - MIN_SPAN_MS, endMs: D })
    expect(spanFrom(0, 100, 300)).toBeNull()
  })

  it('drags the start, the end or the whole segment without overshooting', () => {
    const s = { beginMs: 5000, endMs: 12_000 }
    expect(dragSpan(s, 'begin', -2000, D)).toEqual({ beginMs: 3000, endMs: 12_000 })
    expect(dragSpan(s, 'begin', -9000, D)).toEqual({ beginMs: 0, endMs: 12_000 })
    expect(dragSpan(s, 'begin', 20_000, D)).toEqual({ beginMs: 12_000 - MIN_SPAN_MS, endMs: 12_000 })
    expect(dragSpan(s, 'end', 3000.6, D)).toEqual({ beginMs: 5000, endMs: 15_001 })
    expect(dragSpan(s, 'end', -20_000, D)).toEqual({ beginMs: 5000, endMs: 5000 + MIN_SPAN_MS })
    expect(dragSpan(s, 'end', 99_000, D)).toEqual({ beginMs: 5000, endMs: D })
    expect(dragSpan(s, 'move', 4000, D)).toEqual({ beginMs: 9000, endMs: 16_000 })
    expect(dragSpan(s, 'move', 99_000, D)).toEqual({ beginMs: D - 7000, endMs: D })
    expect(dragSpan(s, 'move', -99_000, D)).toEqual({ beginMs: 0, endMs: 7000 })
  })

  it('marks start and end at the current time; a reversed mark starts over', () => {
    const a = markPending(null, 'begin', 5000.2)
    expect(a).toEqual({ beginMs: 5000 })
    expect(isComplete(a)).toBe(false)
    const b = markPending(a, 'end', 12_000)
    expect(b).toEqual({ beginMs: 5000, endMs: 12_000 })
    expect(isComplete(b)).toBe(true)
    // correct the start with the segment already complete
    expect(markPending(b, 'begin', 6000)).toEqual({ beginMs: 6000, endMs: 12_000 })
    // end before the start, or almost on top of it: the start is discarded
    expect(markPending(a, 'end', 3000)).toEqual({ endMs: 3000 })
    expect(markPending(a, 'end', 5200)).toEqual({ endMs: 5200 })
    // end first, start later
    expect(markPending(markPending(null, 'end', 9000), 'begin', 2000)).toEqual({ beginMs: 2000, endMs: 9000 })
    expect(markPending({ endMs: 9000 }, 'begin', 9500)).toEqual({ beginMs: 9500 })
  })

  it('spreads overlapping segments across lanes', () => {
    const s = (b: number, e: number) => ({ beginMs: b, endMs: e })
    expect(assignLanes([s(0, 5), s(5, 9), s(2, 7), s(3, 4), s(8, 12)])).toEqual([0, 0, 1, 2, 1])
    expect(assignLanes([s(0, 10), s(1, 10), s(2, 10)], 2)).toEqual([0, 1, 0])
    expect(assignLanes([])).toEqual([])
  })

  it('places axis ticks at round steps depending on the width', () => {
    expect(ticks(26_000, 520)).toEqual([0, 5000, 10_000, 15_000, 20_000, 25_000])
    expect(ticks(26_000, 2000)).toEqual(Array.from({ length: 27 }, (_, i) => i * 1000))
    expect(ticks(3_600_000, 640)).toEqual([0, 600_000, 1_200_000, 1_800_000, 2_400_000, 3_000_000, 3_600_000])
    expect(ticks(0, 500)).toEqual([])
  })
})
