import { describe, expect, it } from 'vitest'
import { borderPoint, bounds, edgeEnds, fit, nodeText, nodeWidth, zoomAt } from './geometry.ts'

describe('network geometry', () => {
  it('long text is trimmed and the width stays bounded', () => {
    expect(nodeText('  Working   at home ')).toBe('Working at home')
    const long = 'A category with a very long name that does not fit'
    expect(nodeText(long)).toHaveLength(30)
    expect(nodeText(long).endsWith('…')).toBe(true)
    expect(nodeWidth('A')).toBe(120)
    expect(nodeWidth(long)).toBe(260)
  })

  it('the arrow touches the edge of the node, not its center', () => {
    const a = { x: 0, y: 0, w: 100, h: 40 }
    expect(borderPoint(a, { x: 500, y: 20 }, 0)).toEqual({ x: 100, y: 20 })
    expect(borderPoint(a, { x: 50, y: -300 }, 0)).toEqual({ x: 50, y: 0 })
    const b = { x: 300, y: 0, w: 100, h: 40 }
    expect(edgeEnds(a, b)).toEqual({ x1: 103, y1: 20, x2: 297, y2: 20 })
  })

  it('fitting leaves everything visible and centered', () => {
    const box = bounds([
      { x: 0, y: 0, w: 100, h: 40 },
      { x: 400, y: 300, w: 100, h: 40 },
    ])
    expect(box).toEqual({ x: -40, y: -40, w: 580, h: 420 })
    const v = fit(box, 1160, 420)
    expect(v.k).toBe(1)
    // the center of the content lands on the center of the view
    expect((box.x + box.w / 2) * v.k + v.tx).toBe(580)
    expect((box.y + box.h / 2) * v.k + v.ty).toBe(210)
  })

  it('zooming keeps the point under the cursor still', () => {
    const v = { k: 1, tx: 10, ty: 20 }
    const z = zoomAt(v, 2, { x: 110, y: 120 })
    expect(z.k).toBe(2)
    // the point (100, 100) of the drawing is still at (110, 120)
    expect(100 * z.k + z.tx).toBe(110)
    expect(100 * z.k + z.ty).toBe(120)
    expect(zoomAt(v, 100, { x: 0, y: 0 }).k).toBe(3)
  })
})
