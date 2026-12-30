import { describe, expect, it } from 'vitest'
import { newProject, type Anchor, type Selection, type Source } from '../../qdpx/model.ts'
import { documentNumber, paragraphAt, quoteNumbers, quoteRef, quoteWhere } from './quoteId.ts'

const sel = (id: string, anchor: Anchor): Selection => ({ id, sourceId: 'd', name: id, anchor, codingIds: [], noteIds: [] })
const TEXT = 'Q: Hello.\n\nA: A normal week.\nThe answer goes on.\n\nQ: And then?'

describe('human-readable quote identifier', () => {
  it('numbers in reading order, not in the order they were created', () => {
    const sels = [sel('c', { kind: 'text', start: 40, end: 50 }), sel('a', { kind: 'text', start: 3, end: 8 }), sel('b', { kind: 'text', start: 13, end: 20 })]
    const n = quoteNumbers(sels)
    expect([n.get('a'), n.get('b'), n.get('c')]).toEqual([1, 2, 3])
  })

  it('quotes with the same anchor share a number; the whole document goes first', () => {
    const sels = [sel('x', { kind: 'text', start: 3, end: 8 }), sel('y', { kind: 'text', start: 3, end: 8 }), sel('w', { kind: 'whole' }), sel('z', { kind: 'text', start: 20, end: 25 })]
    const n = quoteNumbers(sels)
    expect(n.get('w')).toBe(1)
    expect(n.get('x')).toBe(2)
    expect(n.get('y')).toBe(2)
    expect(n.get('z')).toBe(3)
  })

  it('in audio and video it sorts by time; in PDFs by page', () => {
    const av = quoteNumbers([sel('late', { kind: 'av', beginMs: 60_000, endMs: 70_000 }), sel('early', { kind: 'av', beginMs: 1_000, endMs: 5_000 })])
    expect(av.get('early')).toBe(1)
    const pdf = quoteNumbers([sel('p3', { kind: 'pdf', page: 2, x1: 0, y1: 500, x2: 10, y2: 520 }), sel('p1', { kind: 'pdf', page: 0, x1: 0, y1: 100, x2: 10, y2: 120 })])
    expect(pdf.get('p1')).toBe(1)
    expect(pdf.get('p3')).toBe(2)
  })

  it('counts paragraphs by lines with text (blank lines do not count)', () => {
    expect(paragraphAt(TEXT, 0)).toBe(1)
    expect(paragraphAt(TEXT, TEXT.indexOf('A normal'))).toBe(2)
    expect(paragraphAt(TEXT, TEXT.indexOf('The answer'))).toBe(3)
    expect(paragraphAt(TEXT, TEXT.indexOf('And then'))).toBe(4)
    // on a blank line: the previous paragraph
    expect(paragraphAt(TEXT, TEXT.indexOf('\n\n') + 1)).toBe(1)
  })

  it('says where the quote is in words and builds “document:quote”', () => {
    const src = { text: TEXT } as Source
    expect(quoteWhere(sel('a', { kind: 'text', start: TEXT.indexOf('The answer'), end: TEXT.length }), src)).toBe('paragraph 3')
    expect(quoteWhere(sel('b', { kind: 'pdf', page: 1, x1: 0, y1: 0, x2: 1, y2: 1 }), src)).toBe('page 2')
    expect(quoteWhere(sel('c', { kind: 'av', beginMs: 12_000, endMs: 75_000 }), src)).toBe('0:12 – 1:15')
    expect(quoteWhere(sel('d', { kind: 'whole' }), src)).toBe('whole document')
    expect(quoteRef(3, 12)).toBe('3:12')
  })

  it('the document number follows the order of the document list', () => {
    const p = newProject('x')
    p.sourceOrder = ['s1', 's2', 's3']
    expect(documentNumber(p, 's3')).toBe(3)
    expect(documentNumber(p, 'other')).toBe(0)
  })
})
