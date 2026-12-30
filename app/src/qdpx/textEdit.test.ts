import { describe, expect, it } from 'vitest'
import { diffChanges, diffText, mapPosition, mapThrough } from './textEdit.ts'

describe('correct text without losing positions', () => {
  it('diffText finds the smallest change', () => {
    expect(diffText('hola', 'hola')).toBeNull()
    expect(diffText('lo pasa a Arto bien', 'lo pasa harto bien')).toEqual({ start: 8, end: 11, insert: 'ha' })
    expect(diffText('abc', 'abXc')).toEqual({ start: 2, end: 2, insert: 'X' })
    expect(diffText('aaa', 'aa')).toEqual({ start: 2, end: 3, insert: '' })
  })

  it('diffChanges separates corrections in different parts of the text', () => {
    const before = 'P: ¿Cómo estás?'
    const after = 'Entrevistadora: ¿Cómo estás hoy?'
    const ch = diffChanges(before, after)
    expect(ch).toEqual([
      { start: 0, end: 1, insert: 'Entrevistadora' },
      { start: 14, end: 14, insert: ' hoy' },
    ])
    const s = before.indexOf('Cómo')
    expect(after.slice(mapThrough(ch, s, 'start'), mapThrough(ch, s + 4, 'end'))).toBe('Cómo')
    expect(diffChanges('lo pasa a Arto bien', 'lo pasa harto bien')).toEqual([{ start: 8, end: 14, insert: 'harto' }])
    expect(diffChanges('igual', 'igual')).toEqual([])
  })

  it('diffChanges rebuilds the new text', () => {
    const pairs = [
      ['', 'hola'],
      ['hola', ''],
      ['uno dos tres', 'uno tres'],
      ['a, b; c.', 'a b c'],
      ['Mis colegas están cansados', 'Mis colegas, que están muy cansados'],
    ]
    for (const [b, a] of pairs) {
      let out = ''
      let at = 0
      for (const ch of diffChanges(b, a)) {
        out += b.slice(at, ch.start) + ch.insert
        at = ch.end
      }
      expect(out + b.slice(at)).toBe(a)
    }
  })

  it('positions before do not move, those after shift', () => {
    const ch = { start: 5, end: 8, insert: 'XXXXX' }
    expect(mapPosition(2, ch, 'start')).toBe(2)
    expect(mapPosition(10, ch, 'end')).toBe(12)
    expect(mapPosition(5, ch, 'start')).toBe(5)
    expect(mapPosition(8, ch, 'end')).toBe(10)
    // inside what was replaced: start at the beginning of the new part, end at its end
    expect(mapPosition(6, ch, 'start')).toBe(5)
    expect(mapPosition(6, ch, 'end')).toBe(10)
  })

  it('an insertion right at the edge of a quote stays outside it', () => {
    const ins = { start: 4, end: 4, insert: 'zz' }
    expect(mapPosition(4, ins, 'start')).toBe(6)
    expect(mapPosition(4, ins, 'end')).toBe(4)
  })

  it('mapThrough accumulates several changes in order', () => {
    const before = 'uno dos tres cuatro'
    const changes = [
      { start: 0, end: 3, insert: 'UNO!' },
      { start: 8, end: 12, insert: '3' },
    ]
    const after = 'UNO! dos 3 cuatro'
    const word = (w: string) => [before.indexOf(w), before.indexOf(w) + w.length]
    for (const w of ['dos', 'cuatro']) {
      const [s, e] = word(w)
      expect(after.slice(mapThrough(changes, s, 'start'), mapThrough(changes, e, 'end'))).toBe(w)
    }
    const [s, e] = word('tres')
    expect(after.slice(mapThrough(changes, s, 'start'), mapThrough(changes, e, 'end'))).toBe('3')
  })
})
