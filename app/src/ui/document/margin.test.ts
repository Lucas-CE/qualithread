import { describe, expect, it } from 'vitest'
import { layoutMargin } from './margin.ts'

describe('layoutMargin', () => {
  it('puts bars that do not touch in the same lane', () => {
    const { placed, lanes } = layoutMargin(
      [
        { key: 'a', top: 0, bottom: 40 },
        { key: 'b', top: 60, bottom: 90 },
      ],
      20,
    )
    expect(lanes).toBe(1)
    expect(placed.map((b) => b.lane)).toEqual([0, 0])
  })

  it('opens new lanes for overlapping bars and the longest one goes outside', () => {
    const { placed, lanes } = layoutMargin(
      [
        { key: 'short', top: 10, bottom: 30 },
        { key: 'long', top: 10, bottom: 200 },
        { key: 'medium', top: 50, bottom: 80 },
      ],
      20,
    )
    const by = Object.fromEntries(placed.map((b) => [b.key, b]))
    expect(lanes).toBe(2)
    expect(by.long.lane).toBe(0)
    expect(by.short.lane).toBe(1)
    // “medium” starts after “short” ends: it reuses its lane.
    expect(by.medium.lane).toBe(1)
  })

  it('pushes the labels down so they do not cover each other', () => {
    const { placed } = layoutMargin(
      [
        { key: 'a', top: 0, bottom: 100 },
        { key: 'b', top: 5, bottom: 100 },
        { key: 'c', top: 200, bottom: 220 },
      ],
      20,
      2,
    )
    expect(placed.map((b) => b.labelTop)).toEqual([0, 22, 200])
  })

  it('a label with several codes takes more height', () => {
    const { placed } = layoutMargin(
      [
        { key: 'a', top: 0, bottom: 100, labelHeight: 60 },
        { key: 'b', top: 10, bottom: 100 },
      ],
      20,
      2,
    )
    expect(placed.map((b) => b.labelTop)).toEqual([0, 62])
  })

  it('does not fail without quotes', () => {
    expect(layoutMargin([], 20)).toEqual({ placed: [], lanes: 0 })
  })
})
