import { describe, expect, it } from 'vitest'
import { newProject, type Anchor, type Project } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { applyOps, type Command } from '../store/ops.ts'
import {
  agreement,
  agreementSheets,
  codersOf,
  defaultPair,
  disagreements,
  intersect,
  kappaLabel,
  measures,
  subtract,
  union,
  verdict,
  type AgreementOptions,
} from './agreement.ts'

const run = (p: Project, cmd: Command | null) => applyOps(p, cmd!.do)

/**
 * Krippendorff's nominal α calculated "the long way", with the coincidence matrix of values per unit
 * (Krippendorff 2011, "Computing Krippendorff's alpha-reliability"), to check the closed formula against.
 */
function alphaLongWay(units: [number, number][]): number {
  const o = new Map<string, number>()
  const add = (c: number, k: number, w: number) => o.set(`${c},${k}`, (o.get(`${c},${k}`) ?? 0) + w)
  // Each unit with 2 values gives ordered pairs (v1,v2) and (v2,v1), with weight 1/(m−1) = 1.
  for (const [x, y] of units) {
    add(x, y, 1)
    add(y, x, 1)
  }
  const vals = [...new Set(units.flat())]
  const nc = (c: number) => vals.reduce((s, k) => s + (o.get(`${c},${k}`) ?? 0), 0)
  const n = vals.reduce((s, c) => s + nc(c), 0)
  let Do = 0
  let De = 0
  for (const c of vals)
    for (const k of vals)
      if (c !== k) {
        Do += o.get(`${c},${k}`) ?? 0
        De += nc(c) * nc(k)
      }
  return 1 - ((n - 1) * Do) / De
}

describe('measures on the 2×2 table', () => {
  it('perfect agreement: everything is 1', () => {
    const m = measures({ both: 30, onlyA: 0, onlyB: 0, neither: 70 })
    expect(m.percent).toBe(1)
    expect(m.overlap).toBe(1)
    expect(m.kappa).toBe(1)
    expect(m.alpha).toBe(1)
  })

  it('total disagreement (one coded exactly what the other did not): agreement 0 and negative coefficients', () => {
    // 10 characters: A coded the first 5, B the last 5.
    const m = measures({ both: 0, onlyA: 5, onlyB: 5, neither: 0 })
    expect(m.percent).toBe(0)
    expect(m.overlap).toBe(0)
    // pe = (5·5 + 5·5)/100 = 0.5 → κ = (0 − 0.5)/(1 − 0.5) = −1
    expect(m.kappa).toBe(-1)
    // n = 20, n₁ = n₀ = 10, b + c = 10 → α = 1 − 19·10/100 = −0.9
    expect(m.alpha).toBeCloseTo(-0.9, 12)
  })

  it('case calculated by hand', () => {
    // N = 10 characters. A codes [0,4), B codes [2,6).
    // a = 2 (characters 2 and 3), b = 2 (0 and 1), c = 2 (4 and 5), d = 4 (6 to 9).
    // Agreement = (a + d)/N = 6/10 = 0.6.  Overlap = a/(a+b+c) = 2/6 = 0.333…
    // κ: po = 0.6; pe = [(a+b)(a+c) + (c+d)(b+d)]/N² = (4·4 + 6·6)/100 = 0.52; κ = 0.08/0.48 = 0.1666…
    // α: n = 20; n₁ = 2a+b+c = 8; n₀ = 2d+b+c = 12; α = 1 − 19·(b+c)/(n₀·n₁) = 1 − 76/96 = 0.208333…
    const m = measures({ both: 2, onlyA: 2, onlyB: 2, neither: 4 })
    expect(m.percent).toBeCloseTo(0.6, 12)
    expect(m.overlap).toBeCloseTo(1 / 3, 12)
    expect(m.kappa).toBeCloseTo(1 / 6, 12)
    expect(m.alpha).toBeCloseTo(0.208333333333, 10)
  })

  it('the closed formula of α matches the full coincidence matrix', () => {
    const cases: [number, number, number, number][] = [
      [2, 2, 2, 4],
      [37, 5, 11, 400],
      [1, 0, 3, 9],
      [120, 40, 7, 3],
    ]
    for (const [a, b, c, d] of cases) {
      const units: [number, number][] = [
        ...Array.from({ length: a }, () => [1, 1] as [number, number]),
        ...Array.from({ length: b }, () => [1, 0] as [number, number]),
        ...Array.from({ length: c }, () => [0, 1] as [number, number]),
        ...Array.from({ length: d }, () => [0, 0] as [number, number]),
      ]
      expect(measures({ both: a, onlyA: b, onlyB: c, neither: d }).alpha).toBeCloseTo(alphaLongWay(units), 12)
    }
  })

  it('without variation neither κ nor α can be calculated', () => {
    const none = measures({ both: 0, onlyA: 0, onlyB: 0, neither: 50 })
    expect(none.percent).toBe(1)
    expect(Number.isNaN(none.kappa)).toBe(true)
    expect(Number.isNaN(none.alpha)).toBe(true)
    expect(Number.isNaN(none.overlap)).toBe(true)
    expect(verdict(none.alpha)).toBe('sin-dato')
  })

  it('interpretation with the documented thresholds', () => {
    expect(verdict(0.8)).toBe('confiable')
    expect(verdict(0.79)).toBe('tentativo')
    expect(verdict(0.667)).toBe('tentativo')
    expect(verdict(0.6)).toBe('insuficiente')
    expect(kappaLabel(0.65)).toBe('substantial')
    expect(kappaLabel(-0.1)).toBe('worse than chance')
  })
})

describe('intervals', () => {
  it('joins, intersects and subtracts', () => {
    expect(union([[5, 8], [0, 3], [2, 4], [8, 9]])).toEqual([[0, 4], [5, 9]])
    expect(intersect([[0, 4], [6, 10]], [[2, 7], [9, 12]])).toEqual([[2, 4], [6, 7], [9, 10]])
    expect(subtract([[0, 10]], [[2, 3], [5, 7]])).toEqual([[0, 2], [3, 5], [7, 10]])
    expect(subtract([[0, 4], [6, 8]], [[0, 10]])).toEqual([])
  })
})

/**
 * Two documents coded by two people (Ana and Beto) with the codes "Carga" and "Apoyo".
 * D1 = "0123456789" (10 characters), D2 = "abcdefghij" (10), D3 not coded by Beto.
 */
function build() {
  let p = newProject('Acuerdo')
  p = { ...p, users: { ana: { id: 'ana', name: 'Ana' }, beto: { id: 'beto', name: 'Beto' } } }
  const d1 = makeTextSource({}, 'D1', '0123456789')
  const d2 = makeTextSource({}, 'D2', 'abcdefghij')
  const d3 = makeTextSource({}, 'D3', 'zzzzzzzzzz')
  p = run(p, cmdAddSources([d1, d2, d3]))
  const carga = makeCode('Carga')
  const apoyo = makeCode('Apoyo')
  p = run(p, cmdCreateCode(carga))
  p = run(p, cmdCreateCode(apoyo))
  const q = (who: string, src: string, anchor: Anchor, codes: string[]) => {
    const cmd = cmdCreateQuotation(p, { userId: who }, src, anchor, 'x', codes)
    p = run(p, cmd)
    return cmd.quotationId
  }
  // Carga in D1: Ana [0,4), Beto [2,6)  → the case by hand above.
  const qa = q('ana', d1.id, { kind: 'text', start: 0, end: 4 }, [carga.id])
  const qb = q('beto', d1.id, { kind: 'text', start: 2, end: 6 }, [carga.id])
  // Apoyo in D2: both [3,8) (perfect agreement), and Ana also in D1 [8,10).
  q('ana', d2.id, { kind: 'text', start: 3, end: 8 }, [apoyo.id])
  q('beto', d2.id, { kind: 'text', start: 3, end: 8 }, [apoyo.id])
  q('ana', d1.id, { kind: 'text', start: 8, end: 10 }, [apoyo.id])
  // Ana coded D3; Beto did not: it is left out if only the documents of both are asked for.
  q('ana', d3.id, { kind: 'text', start: 0, end: 10 }, [carga.id])
  // A made-up PDF region does not enter the calculation (it is counted separately).
  q('beto', d2.id, { kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 10, y2: 10 }, [carga.id])
  return { p, d1, d2, d3, carga, apoyo, qa, qb }
}

describe('agreement in a project', () => {
  it('lists the coders', () => {
    const { p } = build()
    expect(codersOf(p).map((c) => [c.name, c.codings])).toEqual([
      ['Ana', 4],
      ['Beto', 3],
    ])
  })

  it('by default compares whoever codes on this computer with the other one', () => {
    const { p, d1, carga } = build()
    // Without a current user: the two who coded the most (as before).
    expect(defaultPair(p)).toEqual(['ana', 'beto'])
    // Beto on his computer: he goes first.
    expect(defaultPair(p, 'beto')).toEqual(['beto', 'ana'])
    // A user who has not coded anything yet does not change the pair.
    expect(defaultPair({ ...p, users: { ...p.users, caro: { id: 'caro', name: 'Caro' } } }, 'caro')).toEqual(['ana', 'beto'])
    // What has no author (coded before choosing who codes) only enters if there is no other person.
    let q = p
    for (let k = 0; k < 6; k++) q = run(q, cmdCreateQuotation(q, {}, d1.id, { kind: 'text', start: k, end: k + 1 }, 'x', [carga.id]))
    expect(codersOf(q)[0].id).toBe('')
    expect(defaultPair(q, 'beto')).toEqual(['beto', 'ana'])
    expect(defaultPair(q)).toEqual(['', 'ana'])
  })

  it('by code and in total, over the documents both of them coded', () => {
    const { p, carga, apoyo, d3 } = build()
    const o: AgreementOptions = { coderA: 'ana', coderB: 'beto', codeIds: [carga.id, apoyo.id] }
    const r = agreement(p, o)
    expect(r.documents).toBe(2)
    expect(r.skippedSources).toBe(1)
    expect(r.chars).toBe(20)
    expect(r.excluded).toBe(1)
    const [c, a] = r.rows
    // Carga: a = 2, b = 2, c = 2, d = 20 − 6 = 14.
    expect(c.counts).toEqual({ both: 2, onlyA: 2, onlyB: 2, neither: 14 })
    expect(c.percent).toBeCloseTo(16 / 20, 12)
    // Apoyo: a = 5 (D2), b = 2 (D1 [8,10)), c = 0, d = 13.
    expect(a.counts).toEqual({ both: 5, onlyA: 2, onlyB: 0, neither: 13 })
    expect(a.quotesA).toBe(2)
    expect(a.quotesB).toBe(1)
    // Total = sum of the two tables.
    expect(r.total.counts).toEqual({ both: 7, onlyA: 4, onlyB: 2, neither: 27 })
    expect(r.total.alpha).toBeCloseTo(measures({ both: 7, onlyA: 4, onlyB: 2, neither: 27 }).alpha, 12)
    // With all the documents, D3 enters: Ana coded its 10 characters and Beto nothing.
    const all = agreement(p, { ...o, onlyCodedByBoth: false })
    expect(all.chars).toBe(30)
    expect(all.rows[0].counts).toEqual({ both: 2, onlyA: 12, onlyB: 2, neither: 14 })
    expect(all.streams.some((s) => s.sourceId === d3.id)).toBe(true)
  })

  it('two coders who mark exactly the same: perfect agreement', () => {
    let { p, carga, apoyo } = build()
    // Carla repeats each of Ana's codings (in quotes of her own).
    for (const c of Object.values(p.codings).filter((c) => c.createdBy === 'ana')) {
      const q = p.selections[c.selectionId]
      p = run(p, cmdCreateQuotation(p, { userId: 'carla' }, q.sourceId, q.anchor, q.name, [c.codeId]))
    }
    const r = agreement(p, { coderA: 'ana', coderB: 'carla', codeIds: [carga.id, apoyo.id] })
    for (const row of r.rows) {
      expect(row.percent).toBe(1)
      expect(row.alpha).toBe(1)
      expect(row.kappa).toBe(1)
    }
  })

  it('overlapping quotes by the same coder do not count twice', () => {
    let { p, d1, carga } = build()
    p = run(p, cmdCreateQuotation(p, { userId: 'ana' }, d1.id, { kind: 'text', start: 1, end: 3 }, 'x', [carga.id]))
    const r = agreement(p, { coderA: 'ana', coderB: 'beto', codeIds: [carga.id] })
    expect(r.rows[0].counts).toEqual({ both: 2, onlyA: 2, onlyB: 2, neither: 14 })
  })

  it('emojis count as one character', () => {
    let p = newProject('Emoji')
    p = { ...p, users: { a: { id: 'a', name: 'A' }, b: { id: 'b', name: 'B' } } }
    const s = makeTextSource({}, 'D', 'ok 😀 ok') // 8 UTF-16 units, 7 characters
    p = run(p, cmdAddSources([s]))
    const k = makeCode('K')
    p = run(p, cmdCreateCode(k))
    p = run(p, cmdCreateQuotation(p, { userId: 'a' }, s.id, { kind: 'text', start: 3, end: 5 }, '😀', [k.id]))
    p = run(p, cmdCreateQuotation(p, { userId: 'b' }, s.id, { kind: 'text', start: 0, end: 2 }, 'ok', [k.id]))
    const r = agreement(p, { coderA: 'a', coderB: 'b', codeIds: [k.id] })
    expect(r.chars).toBe(7)
    expect(r.rows[0].counts).toEqual({ both: 0, onlyA: 1, onlyB: 2, neither: 4 })
  })

  it('disagreements: what one coded and the other did not, with the quote to open it', () => {
    const { p, d1, carga, qa, qb } = build()
    const d = disagreements(p, { coderA: 'ana', coderB: 'beto', codeIds: [carga.id] }, carga.id)
    expect(d.map((x) => [x.sourceId === d1.id, x.start, x.end, x.who, x.chars])).toEqual([
      [true, 0, 2, 'A', 2],
      [true, 4, 6, 'B', 2],
    ])
    expect(d[0].quoteId).toBe(qa)
    expect(d[1].quoteId).toBe(qb)
    expect(d[0].otherCodeIds).toEqual([])
  })

  it('says which other code the other coder saw it with', () => {
    let { p, d1, carga, apoyo } = build()
    // Beto marked [0,2) with "Apoyo": where Ana put "Carga" and he did not, he saw "Apoyo".
    p = run(p, cmdCreateQuotation(p, { userId: 'beto' }, d1.id, { kind: 'text', start: 0, end: 2 }, '01', [apoyo.id]))
    const d = disagreements(p, { coderA: 'ana', coderB: 'beto', codeIds: [carga.id] }, carga.id)
    expect(d[0].otherCodeIds).toEqual([apoyo.id])
    // And the other way around: where only Beto put "Carga" ([4,6)), Ana had nothing.
    expect(d[1].otherCodeIds).toEqual([])
  })

  it('builds the Excel sheets with the total, the disagreements and the method', () => {
    const { p, carga, apoyo } = build()
    const o: AgreementOptions = { coderA: 'ana', coderB: 'beto', codeIds: [carga.id, apoyo.id] }
    const sheets = agreementSheets(p, o, agreement(p, o))
    expect(sheets.map((s) => s.name)).toEqual(['Agreement', 'Disagreements', 'Method'])
    expect(sheets[0].rows[0][0]).toBe('Code')
    expect(sheets[0].rows.at(-1)![0]).toBe('Total (all codes)')
    expect(sheets[0].rows[1][9]).toBeCloseTo(measures({ both: 2, onlyA: 2, onlyB: 2, neither: 14 }).alpha, 3)
    expect(sheets[1].rows.length).toBe(1 + 2 + 1) // header + 2 from Carga + 1 from Apoyo
    expect(sheets[1].rows[1][6]).toBe('01')
  })
})
