import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateTextQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { applyOps } from '../store/ops.ts'
import { examples, suggestCodes, type Labeled } from './suggest.ts'

const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs)
  return xs.map((x) => x / n)
}

describe('suggest codes from similar quotes', () => {
  const items: Labeled[] = [
    { id: 'a', vec: unit(1, 0, 0), codeIds: ['cansancio'] },
    { id: 'b', vec: unit(0.95, 0.05, 0), codeIds: ['cansancio', 'carga'] },
    { id: 'c', vec: unit(0, 1, 0), codeIds: ['apoyo'] },
    { id: 'd', vec: unit(0, 0.9, 0.1), codeIds: ['apoyo'] },
    { id: 'e', vec: unit(0, 0, 1), codeIds: [] },
  ]

  it('votes for the code of the most similar quotes and brings the one that justifies it', () => {
    const s = suggestCodes(unit(1, 0.1, 0), items)
    expect(s[0]).toMatchObject({ codeId: 'cansancio' })
    expect(['a', 'b']).toContain(s[0].evidenceId)
    expect(s[0].score).toBeGreaterThan(0.5)
    expect(s.map((x) => x.codeId)).toContain('carga')
    // the scores are shares of a vote: they do not add up to more than the number of codes per quote
    expect(s.every((x) => x.score > 0 && x.score <= 1)).toBe(true)
  })

  it('excluded quotes and those without codes do not vote; without examples there are no suggestions', () => {
    const s = suggestCodes(unit(1, 0, 0), items, { excludeIds: new Set(['a', 'b']), minScore: 0 })
    expect(s[0].codeId).toBe('apoyo')
    expect(s.find((x) => x.codeId === 'cansancio')).toBeUndefined()
    expect(suggestCodes(unit(1, 0, 0), [])).toEqual([])
  })

  it('with a low temperature the most similar quote decides; respects top and minScore', () => {
    const s = suggestCodes(unit(0, 1, 0.02), items, { temperature: 0.001, top: 1 })
    expect(s).toHaveLength(1)
    expect(s[0]).toMatchObject({ codeId: 'apoyo', evidenceId: 'c' })
    expect(s[0].score).toBeCloseTo(1, 3)
  })

  it('the examples join the quotes of the same place (one per code, as NVivo exports them)', () => {
    let p = newProject('x')
    const src = makeTextSource({}, 'E1', 'Estoy agotada y nadie me ayuda.')
    p = applyOps(p, cmdAddSources([src])!.do)
    const c1 = makeCode('Cansancio')
    const c2 = makeCode('Soledad')
    const q1 = cmdCreateTextQuotation(p, {}, src.id, 0, 30, [c1.id], [c1])
    p = applyOps(p, q1.do)
    const q2 = cmdCreateTextQuotation(p, {}, src.id, 0, 30, [c2.id], [c2])
    p = applyOps(p, q2.do)
    const ex = examples(p)
    expect(ex).toHaveLength(1)
    expect(new Set(ex[0].codeIds)).toEqual(new Set([c1.id, c2.id]))
    expect(ex[0].text).toBe('Estoy agotada y nadie me ayuda')
  })
})
