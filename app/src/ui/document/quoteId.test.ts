import { describe, expect, it } from 'vitest'
import { newProject, type Anchor, type Selection, type Source } from '../../qdpx/model.ts'
import { documentNumber, paragraphAt, quoteNumber, quoteRef, quoteWhere } from './quoteId.ts'

const sel = (id: string, anchor: Anchor): Selection => ({ id, sourceId: 'd', name: id, anchor, codingIds: [], noteIds: [] })
const TEXT = 'Q: Hello.\n\nA: A normal week.\nThe answer goes on.\n\nQ: And then?'

describe('human-readable quote identifier', () => {
  it('a card takes the smallest number of the quotes it groups', () => {
    const p = newProject('x')
    p.numbers = { x: { scope: 'd', n: 5 }, y: { scope: 'd', n: 2 } }
    expect(quoteNumber(p, [sel('x', { kind: 'whole' }), sel('y', { kind: 'whole' })])).toBe(2)
    expect(quoteNumber(p, [sel('other', { kind: 'whole' })])).toBeUndefined()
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

  it('the document number is the fixed one, not its place in the list', () => {
    const p = newProject('x')
    p.sourceOrder = ['s3']
    p.numbers = { s3: { scope: '', n: 3 } }
    expect(documentNumber(p, 's3')).toBe(3)
    expect(documentNumber(p, 'other')).toBe(0)
  })
})
