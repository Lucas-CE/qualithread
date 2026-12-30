import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateTextQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { applyOps } from '../store/ops.ts'
import { coveredByCode, passages, rankByMeaning, sentences } from './meaning.ts'

const TEXT = 'P: ¿Cómo estás?\n\nR: Agotada, la verdad. Corrijo pruebas hasta tarde todas las noches. ¿Y tú?\nR: «No doy más» dije ayer… y me fui a dormir.'

describe('search by meaning', () => {
  it('splits into sentences without the spaces at the edges', () => {
    const t = 'Uno dos. Tres «cuatro.» Cinco'
    expect(sentences(t).map((s) => t.slice(s.start, s.end))).toEqual(['Uno dos.', 'Tres «cuatro.»', 'Cinco'])
    const en = 'One two. She said ‘three.’ Four'
    expect(sentences(en).map((s) => en.slice(s.start, s.end))).toEqual(['One two.', 'She said ‘three.’', 'Four'])
  })

  it('paragraphs or sentences of the documents, without the very short ones', () => {
    let p = newProject('x')
    const s = makeTextSource({}, 'E1', TEXT)
    p = applyOps(p, cmdAddSources([s])!.do)
    expect(passages(p, 'parrafo').map((x) => x.text)).toEqual([
      'R: Agotada, la verdad. Corrijo pruebas hasta tarde todas las noches. ¿Y tú?',
      'R: «No doy más» dije ayer… y me fui a dormir.',
    ])
    const ss = passages(p, 'oracion')
    expect(ss.map((x) => x.text)).toEqual(['Corrijo pruebas hasta tarde todas las noches.', 'R: «No doy más» dije ayer…'])
    for (const x of ss) expect(TEXT.slice(x.start, x.end)).toBe(x.text)
  })

  it("can leave out the interviewer's questions", () => {
    let p = newProject('x')
    const s = makeTextSource({}, 'E1', 'P: ¿Cuánto tiempo te queda para planificar?\nR: Casi nada, planifico los domingos.\nEntrevistadora: ¿Y te pagan esas horas?\nPedro: no, nunca nos pagan esas horas.')
    p = applyOps(p, cmdAddSources([s])!.do)
    expect(passages(p, 'parrafo', undefined, true).map((x) => x.text)).toEqual(['R: Casi nada, planifico los domingos.', 'Pedro: no, nunca nos pagan esas horas.'])
    expect(passages(p, 'parrafo')).toHaveLength(4)
  })

  it('in English the questions are marked "Q:", "I:" or "Interviewer:", and "P:" is the participant', () => {
    const s = makeTextSource(
      {},
      'E1',
      'Q: How much time do you have left to plan?\nP: Almost none, I plan on Sundays.\nInterviewer: And do they pay you for those hours?\nI: So what do you do about it then?\nI – well, we never get paid for those hours.',
    )
    const p = applyOps(newProject('x'), cmdAddSources([s])!.do)
    expect(passages(p, 'parrafo', undefined, true).map((x) => x.text)).toEqual(['P: Almost none, I plan on Sundays.', 'I – well, we never get paid for those hours.'])
    expect(passages(p, 'parrafo')).toHaveLength(5)
  })

  it('with several queries, averages the three highest similarities', () => {
    const q = [
      [1, 0],
      [0, 1],
      [0.6, 0.8],
      [-1, 0],
    ]
    const [a, b] = rankByMeaning(q, [
      [1, 0],
      [0, -1],
    ])
    expect(a).toBeCloseTo((1 + 0.6 + 0) / 3)
    expect(b).toBeCloseTo((0 + 0 - 0.8) / 3)
    expect(rankByMeaning([[1, 0]], [[0.5, 0.5]])[0]).toBeCloseTo(0.5)
  })

  it('a passage covered by a quote with the code is not offered again', () => {
    let p = newProject('x')
    const s = makeTextSource({}, 'E1', TEXT)
    p = applyOps(p, cmdAddSources([s])!.do)
    const c = makeCode('Agotamiento')
    const start = TEXT.indexOf('Corrijo')
    p = applyOps(p, cmdCreateTextQuotation(p, {}, s.id, start, start + 30, [c.id], [c]).do)
    const [para] = passages(p, 'parrafo')
    const sent = passages(p, 'oracion')[0]
    expect(coveredByCode(p, sent, c.id)).toBe(true)
    expect(coveredByCode(p, para, c.id)).toBe(false)
  })
})
