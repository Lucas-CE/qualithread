// Measures that each region falls on what it covers, comparing with where pdf.js puts the page text. The test PDF
// (scripts/make-regions-fixture.ts) has a normal page, a rotated one (/Rotate 90) and one with the MediaBox shifted
// from the origin; each quote is named after the text it covers.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { importRefiQda } from '../../qdpx/import.ts'
import { dragRect, newRegionRect, nudgeRect } from './regionDraw.ts'
import { anchorFromRect, keepSize, namedAfterText, regionRect, textInRegion, type PdfAnchor, type PdfTextItem, type Rect } from './pdfRegions.ts'

const FIXTURE = join(__dirname, '../../../test-fixtures/regiones.qdpx')

type TextItem = { str: string; transform: number[]; width: number; height: number }

const area = (r: Rect) => r.width * r.height
function overlap(a: Rect, b: Rect): number {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top)
  return w > 0 && h > 0 ? w * h : 0
}
type VP = { convertToViewportPoint(x: number, y: number): number[] }
/** Rectangle in user space → pixels, converted separately from regionRect (without adding the origin). */
const userRect = (vp: VP, [ux1, uy1, ux2, uy2]: number[]) => toRect([...vp.convertToViewportPoint(ux1, uy1), ...vp.convertToViewportPoint(ux2, uy2)])
const toRect = ([x1, y1, x2, y2]: number[]): Rect => ({
  left: Math.min(x1, x2),
  top: Math.min(y1, y2),
  width: Math.abs(x2 - x1),
  height: Math.abs(y2 - y1),
})

async function load() {
  const { project: p, archive } = await importRefiQda({ fileName: 'regiones.qdpx', data: readFileSync(FIXTURE) })
  const source = Object.values(p.sources).find((s) => s.kind === 'pdf')!
  const bytes = await archive.read(source.mediaFile!.zipEntry!)
  const doc = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise
  const sels = source.selectionIds.map((id) => p.selections[id]).filter((s) => s.anchor.kind === 'pdf')
  return { doc, sels }
}

describe('PDF regions on the page', () => {
  it('each region covers the text or figure it names (normal page, rotated page and shifted MediaBox)', async () => {
    const { doc, sels } = await load()
    expect(sels).toHaveLength(8)
    const seenPages = new Set<number>()
    for (const s of sels) {
      const a = s.anchor as PdfAnchor
      const page = await doc.getPage(a.page + 1)
      const vp = page.getViewport({ scale: 1.5 })
      const region = regionRect(a, vp, page.view)
      const items = (await page.getTextContent()).items as TextItem[]
      const item = items.find((t) => t.str.includes(s.name))
      expect(item, `text "${s.name}" on page ${a.page + 1}`).toBeDefined()
      const [, , , , e, f] = item!.transform
      const h = item!.height
      const i = item!.str.indexOf(s.name)
      const n = item!.str.length
      // Stretch of the word estimated by proportion of characters; vertical band from the baseline to the x-height.
      const x0 = e + (item!.width * i) / n
      const x1 = e + (item!.width * (i + s.name.length)) / n
      const word = userRect(vp, [x0, f, x1, f + 0.7 * h])
      const full = userRect(vp, [x0, f - 0.3 * h, x1, f + 1.1 * h])
      const covered = overlap(region, word) / area(word)
      expect(covered, `"${s.name}" (p. ${a.page + 1}) is covered`).toBeGreaterThan(0.85)
      const isFigure = item!.str === s.name && n < 12 // label inside a figure: the region is the whole figure
      if (!isFigure) expect(area(region) / area(full), `"${s.name}" (p. ${a.page + 1}) is not much larger`).toBeLessThan(2.2)
      else expect(area(region) / (vp.width * vp.height)).toBeLessThan(0.1)
      seenPages.add(a.page)
    }
    expect([...seenPages].sort()).toEqual([0, 1, 2])
  })

  it('on the rotated page the region rotates too (taller than wide over a line that is horizontal in the PDF)', async () => {
    const { doc, sels } = await load()
    const s = sels.find((x) => x.name === 'doce apoderados')!
    const a = s.anchor as PdfAnchor
    expect(a.x2 - a.x1).toBeGreaterThan(a.y2 - a.y1) // in the PDF it is horizontal
    const page = await doc.getPage(a.page + 1)
    const r = regionRect(a, page.getViewport({ scale: 1 }), page.view)
    expect(r.height).toBeGreaterThan(r.width) // on screen, the rotated page shows it vertical
  })
})

describe('drawing new regions', () => {
  it('screen → PDF points → screen returns to the same place (normal, rotated, shifted MediaBox and another zoom)', async () => {
    const { doc, sels } = await load()
    for (const s of sels) {
      const a = s.anchor as PdfAnchor
      const page = await doc.getPage(a.page + 1)
      for (const scale of [1.5, 0.8]) {
        const vp = page.getViewport({ scale })
        const back = anchorFromRect(regionRect(a, vp, page.view), a.page, vp, page.view)
        // integers rounded outward: at most 1 point of difference, and never smaller
        expect(back.x1).toBeLessThanOrEqual(a.x1)
        expect(back.y1).toBeLessThanOrEqual(a.y1)
        expect(back.x2).toBeGreaterThanOrEqual(a.x2)
        expect(back.y2).toBeGreaterThanOrEqual(a.y2)
        expect(Math.max(a.x1 - back.x1, a.y1 - back.y1, back.x2 - a.x2, back.y2 - a.y2), `${s.name} at scale ${scale}`).toBeLessThanOrEqual(1)
        expect(Number.isInteger(back.x1) && Number.isInteger(back.y2)).toBe(true)
      }
    }
  })

  it('the text under each region is exactly what it covers (used to name the quote and for In vivo)', async () => {
    const { doc, sels } = await load()
    const clean = (t: string) => t.replace(/[.,:;]/g, '').trim()
    for (const s of sels) {
      const a = s.anchor as PdfAnchor
      const page = await doc.getPage(a.page + 1)
      const items = (await page.getTextContent()).items as PdfTextItem[]
      expect(clean(textInRegion(items, a, page.view)), `p. ${a.page + 1}`).toBe(s.name)
    }
  })

  it('a region that cuts words in half takes the ones that are mostly inside', async () => {
    const { doc, sels } = await load()
    const a = sels.find((s) => s.name === 'la carga laboral no terminaba nunca')!.anchor as PdfAnchor
    const page = await doc.getPage(1)
    const items = (await page.getTextContent()).items as PdfTextItem[]
    const w = a.x2 - a.x1
    // trim the region to its central stretch: it falls in the middle of “carga” and in the middle of “terminaba”
    const mid = { ...a, x1: Math.round(a.x1 + w * 0.12), x2: Math.round(a.x2 - w * 0.3) }
    const t = textInRegion(items, mid, page.view)
    expect(t.startsWith('carga') || t.startsWith('laboral')).toBe(true)
    expect(t).not.toMatch(/^arga|^rga|^ga /)
    expect(t.split(' ').every((word) => 'Una profesora dijo que la carga laboral no terminaba nunca.'.split(' ').includes(word))).toBe(true)
  })
})

describe('lines that the region cuts', () => {
  const view = [0, 0, 600, 800]
  const item = (str: string, x: number, y: number, width = str.length * 6): PdfTextItem => ({ str, transform: [12, 0, 0, 12, x, y], width, height: 12 })
  const region = (x1: number, x2: number): PdfAnchor => ({ kind: 'pdf', page: 0, x1, x2, y1: 600, y2: 740 })

  it('says that something is missing, so it does not join what nobody said together', () => {
    const items = [item('nobody listened to me in that place', 100, 700), item('and I never went back there again', 100, 680)]
    expect(textInRegion(items, region(90, 400), view)).toBe('nobody listened to me in that place and I never went back there again')
    expect(textInRegion(items, region(90, 200), view)).toMatch(/^nobody listened.* \[…\] and I never/)
  })
  it('does not take the next column for the end of the line', () => {
    const items = [item('first line of this', 50, 700), item('another column', 320, 700), item('goes on here', 50, 680), item('more of it', 320, 680)]
    expect(textInRegion(items, region(40, 300), view)).toBe('first line of this goes on here')
  })
  it('notices it when the line comes in several pieces', () => {
    const items = [item('one', 50, 700, 20), item('two', 74, 700, 20), item('three', 50, 680, 30)]
    expect(textInRegion(items, region(40, 71), view)).toBe('one […] three')
  })
})

describe('moving and adjusting regions', () => {
  it('editing without changing anything does not enlarge it, and moving it there and back leaves it identical (rotated and shifted too)', async () => {
    const { doc, sels } = await load()
    for (const s of sels) {
      const a = s.anchor as PdfAnchor
      const page = await doc.getPage(a.page + 1)
      const vp = page.getViewport({ scale: 1.37 })
      const r = regionRect(a, vp, page.view)
      // adjust without moving anything: rounded to the nearest, not one point more
      expect(anchorFromRect(r, a.page, vp, page.view, 'nearest'), s.name).toEqual(a)
      // move 23 px right and 11 down, and back
      const there = keepSize(a, anchorFromRect({ ...r, left: r.left + 23, top: r.top + 11 }, a.page, vp, page.view, 'nearest'))
      expect(there.x2 - there.x1).toBe(a.x2 - a.x1)
      expect(there.y2 - there.y1).toBe(a.y2 - a.y1)
      const r2 = regionRect(there, vp, page.view)
      const back = keepSize(there, anchorFromRect({ ...r2, left: r2.left - 23, top: r2.top - 11 }, a.page, vp, page.view, 'nearest'))
      expect(back, `${s.name} returns to its place`).toEqual(a)
    }
  })

  it('moving right on screen on the rotated page changes the correct PDF coordinate', async () => {
    const { doc, sels } = await load()
    const s = sels.find((x) => x.name === 'Tabla 2')!
    const a = s.anchor as PdfAnchor
    const page = await doc.getPage(a.page + 1)
    const vp = page.getViewport({ scale: 1 })
    const r = regionRect(a, vp, page.view)
    const moved = keepSize(a, anchorFromRect({ ...r, left: r.left + 50 }, a.page, vp, page.view, 'nearest'))
    // /Rotate 90: right on screen is up in the PDF (y grows) and x does not change
    expect(moved.x1).toBe(a.x1)
    expect(moved.y1).toBe(a.y1 + 50)
  })

  it('the new keyboard region stays inside the page, on the rotated one too', async () => {
    const { doc, sels } = await load()
    const pages = [...new Set(sels.map((s) => (s.anchor as PdfAnchor).page))]
    expect(pages.length).toBe(3)
    for (const n of pages) {
      const page = await doc.getPage(n + 1)
      const vp = page.getViewport({ scale: 1.25 })
      const [vx1, vy1, vx2, vy2] = page.view
      // only the bottom right edge of the page is visible; then it is pushed further with the arrows
      const vis = { left: vp.width - 120, top: vp.height - 60, width: 400, height: 400 }
      let f = newRegionRect({ width: vp.width, height: vp.height }, vis)!
      const step = { x: vp.scale / vp.width, y: vp.scale / vp.height }
      f = nudgeRect(f, { mode: 'move', dx: 500, dy: 500 }, step, { w: 6 / vp.width, h: 6 / vp.height })
      f = nudgeRect(f, { mode: 'resize', dx: 500, dy: 500 }, step, { w: 6 / vp.width, h: 6 / vp.height })
      const r = { left: f.left * vp.width, top: f.top * vp.height, width: f.width * vp.width, height: f.height * vp.height }
      const a = anchorFromRect(r, n, vp, page.view)
      const label = `page ${n + 1} (rotation ${page.rotate})`
      expect(Math.min(a.x1, a.x2), label).toBeGreaterThanOrEqual(0)
      expect(Math.min(a.y1, a.y2), label).toBeGreaterThanOrEqual(0)
      expect(Math.max(a.x1, a.x2), label).toBeLessThanOrEqual(vx2 - vx1)
      expect(Math.max(a.y1, a.y2), label).toBeLessThanOrEqual(vy2 - vy1)
      // and it is drawn where the rectangle was (±1 point because of the outward rounding)
      const back = regionRect(a, vp, page.view)
      expect(Math.abs(back.left - r.left), label).toBeLessThanOrEqual(vp.scale + 1e-6)
      expect(Math.abs(back.top - r.top), label).toBeLessThanOrEqual(vp.scale + 1e-6)
      expect(Math.abs(back.left + back.width - (r.left + r.width)), label).toBeLessThanOrEqual(vp.scale + 1e-6)
      expect(Math.abs(back.top + back.height - (r.top + r.height)), label).toBeLessThanOrEqual(vp.scale + 1e-6)
    }
  })

  it('recognizes when a quote is named after its text (to rename it when it moves)', () => {
    expect(namedAfterText('puntualidad', 'puntualidad.')).toBe(true)
    expect(namedAfterText('The heavy workload', 'the heavy  workload,')).toBe(true)
    expect(namedAfterText('favoritos. Dificultad: Media Tiempo…', 'favoritos.Dificultad: MediaTiempo: 2 horas')).toBe(true) // shortened (ATLAS.ti 8.4)
    expect(namedAfterText('Key moment', 'puntualidad.')).toBe(false) // renamed by hand
    expect(namedAfterText('Region 3', '')).toBe(false)
    expect(namedAfterText('', 'something')).toBe(false)
  })

  it('dragging does not take the region out of the container or leave it smaller than the minimum', () => {
    const r = { left: 0.2, top: 0.3, width: 0.4, height: 0.2 }
    expect(dragRect(r, 'move', undefined, 0.9, -0.9, 0.01, 0.01)).toEqual({ left: 0.6, top: 0, width: 0.4, height: 0.2 })
    const se = dragRect(r, 'resize', 'se', 0.1, 0.05, 0.01, 0.01)
    expect(se.left).toBe(0.2)
    expect(se.width).toBeCloseTo(0.5)
    expect(se.height).toBeCloseTo(0.25)
    const w = dragRect(r, 'resize', 'w', 0.9, 0, 0.05, 0.05) // the left edge does not cross the right one
    expect(w.left + w.width).toBeCloseTo(0.6)
    expect(w.width).toBeCloseTo(0.05)
    const n = dragRect(r, 'resize', 'n', 0, -0.9, 0.01, 0.01) // does not go past the top
    expect(n.top).toBe(0)
    expect(n.top + n.height).toBeCloseTo(0.5)
    expect(dragRect(r, 'resize', 'e', 0.9, 0, 0.01, 0.01).width).toBeCloseTo(0.8) // up to the right edge
  })
})

describe('errors when opening a PDF', () => {
  it('a damaged file gives a clear message', async () => {
    const { pdfErrorMessage } = await import('./pdfjs.ts')
    const err = await getDocument({ data: new TextEncoder().encode('this is not a PDF'), verbosity: 0 }).promise.catch((e: unknown) => e)
    expect(pdfErrorMessage(err)).toBe('The file is not a valid PDF or is damaged.')
  })
})
