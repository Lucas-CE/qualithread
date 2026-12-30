import { describe, expect, it } from 'vitest'
import { newProject, type Anchor, type Project } from '../qdpx/model.ts'
import { applyOps, type Command } from '../store/ops.ts'
import { cmdAddSources, cmdAddUser, cmdCreateCode, cmdDeleteCode, cmdDeleteSet, cmdDeleteSource, cmdDeleteVariable, cmdRemoveUser, cmdCreateQuotation, cmdCreateSet, cmdCreateTextQuotation, cmdCreateVariable, cmdSetVariableValue, cmdUpdateCode, cmdUpdateQuotation, makeCode, makeSet, makeTextSource, makeVariable } from '../store/commands.ts'
import { cellQuotes, codebook, codeIdsOf, codeTable, cooccurrence, describeFilter, filterQuotes, fold, pruneFilter, fullPath, overlaps, quoteText, quoteWhere, relates, type QuoteFilter } from './query.ts'

const run = (p: Project, cmd: Command | null) => applyOps(p, cmd!.do)

/**
 * Three interviews. Codes: Emociones › (Miedo, Alegría), Trabajo.
 * A: "Tengo miedo al despido." [Miedo, Trabajo] · "Me alegra mi equipo." [Alegría]
 * B: "El trabajo me agota" [Trabajo] overlapping "me agota y me asusta" [Miedo]
 * C: "Nada que decir." without codes · a made-up PDF region does not apply
 */
function build() {
  let p = newProject('Prueba')
  const A = makeTextSource({}, 'Entrevista A', 'Tengo miedo al despido. Me alegra mi equipo.')
  const B = makeTextSource({}, 'Entrevista B', 'El trabajo me agota y me asusta.')
  const C = makeTextSource({}, 'Entrevista C', 'Nada que decir.')
  p = run(p, cmdAddSources([A, B, C]))
  const emo = makeCode('Emociones')
  const miedo = makeCode('Miedo', emo.id)
  const alegria = makeCode('Alegría', emo.id)
  const trabajo = makeCode('Trabajo')
  for (const c of [emo, miedo, alegria, trabajo]) p = run(p, cmdCreateCode(c))
  const q = (src: typeof A, text: string, codes: string[]) => {
    const start = src.text!.indexOf(text)
    const cmd = cmdCreateTextQuotation(p, {}, src.id, start, start + text.length, codes)
    p = run(p, cmd)
    return cmd.quotationId
  }
  const a1 = q(A, 'Tengo miedo al despido.', [miedo.id, trabajo.id])
  const a2 = q(A, 'Me alegra mi equipo.', [alegria.id])
  const b1 = q(B, 'El trabajo me agota', [trabajo.id])
  const b2 = q(B, 'me agota y me asusta', [miedo.id])
  const c1 = q(C, 'Nada que decir.', [])
  // variables and groups
  const zona = makeVariable('Zona')
  p = run(p, cmdCreateVariable(zona))
  p = run(p, cmdSetVariableValue(p, A.id, zona.id, 'Rural'))
  p = run(p, cmdSetVariableValue(p, B.id, zona.id, 'Urbana'))
  p = run(p, cmdSetVariableValue(p, C.id, zona.id, 'Rural'))
  const g = makeSet('Primera ronda', { sourceIds: [A.id, B.id] })
  p = run(p, cmdCreateSet(g))
  return { p, A, B, C, emo, miedo, alegria, trabajo, a1, a2, b1, b2, c1, zona, g }
}

describe('quote filter', () => {
  it('without filters gives every quote, in the order of the documents', () => {
    const { p, a1, a2, b1, b2, c1 } = build()
    expect(filterQuotes(p, {}).map((q) => q.id)).toEqual([a1, a2, b1, b2, c1])
  })

  it('by code, with and without subcodes; "any" and "all"', () => {
    const { p, emo, miedo, trabajo, a1, a2, b1, b2 } = build()
    expect(filterQuotes(p, { codeIds: [emo.id] })).toEqual([])
    expect(filterQuotes(p, { codeIds: [emo.id], includeChildren: true }).map((q) => q.id)).toEqual([a1, a2, b2])
    expect(filterQuotes(p, { codeIds: [miedo.id, trabajo.id] }).map((q) => q.id)).toEqual([a1, b1, b2])
    expect(filterQuotes(p, { codeIds: [miedo.id, trabajo.id], codeMode: 'all' }).map((q) => q.id)).toEqual([a1])
  })

  it('without a code, by document, group, variable and text (ignoring accents)', () => {
    const { p, A, zona, g, a1, a2, b1, b2, c1 } = build()
    expect(filterQuotes(p, { uncoded: true }).map((q) => q.id)).toEqual([c1])
    expect(filterQuotes(p, { sourceIds: [A.id] }).map((q) => q.id)).toEqual([a1, a2])
    expect(filterQuotes(p, { setIds: [g.id] }).map((q) => q.id)).toEqual([a1, a2, b1, b2])
    expect(filterQuotes(p, { variable: { variableId: zona.id, value: 'Rural' } }).map((q) => q.id)).toEqual([a1, a2, c1])
    expect(filterQuotes(p, { text: 'ALEGRIA' }).map((q) => q.id)).toEqual([a2]) // by the name of the code
    expect(filterQuotes(p, { text: 'despido' }).map((q) => q.id)).toEqual([a1])
  })

  it('the text search sees a renamed code or a new comment right away (even if the quote is the same)', () => {
    const { p, alegria, a2 } = build()
    expect(filterQuotes(p, { text: 'alegria' }).map((q) => q.id)).toEqual([a2])
    const renamed = run(p, cmdUpdateCode(p, alegria.id, { name: 'Gozo' }))
    expect(renamed.selections[a2]).toBe(p.selections[a2]) // the quote did not change: only the name of its code
    expect(filterQuotes(renamed, { text: 'alegria' })).toEqual([])
    expect(filterQuotes(renamed, { text: 'gozo' }).map((q) => q.id)).toEqual([a2])
    const commented = run(renamed, cmdUpdateQuotation(renamed, a2, { description: 'Pensar en el clima del equipo' }))
    expect(filterQuotes(commented, { text: 'clima' }).map((q) => q.id)).toEqual([a2])
    expect(filterQuotes(renamed, { text: 'clima' })).toEqual([])
  })

  it('text and location of a quote', () => {
    const { p, a1 } = build()
    expect(quoteText(p, p.selections[a1])).toBe('Tengo miedo al despido.')
    expect(quoteWhere(p.selections[a1].anchor, 'Tengo miedo al despido.')).toBe('paragraph 1')
    expect(quoteWhere({ kind: 'text', start: 12, end: 15 }, 'First one.\n\nTwo')).toBe('paragraph 2')
    expect(quoteWhere({ kind: 'pdf', page: 2, x1: 0, y1: 0, x2: 1, y2: 1 })).toBe('page 3')
    expect(quoteWhere({ kind: 'av', beginMs: 65000, endMs: 3725000 })).toBe('1:05 – 1:02:05')
    expect(fold('Ñandú Árbol')).toBe('nandu arbol')
    expect(fold('I don’t')).toBe("i don't") // the curly apostrophe counts as the straight one
  })
})

describe('code × document table', () => {
  it('counts distinct quotes per document, with totals', () => {
    const { p, emo, miedo, trabajo } = build()
    const t = codeTable(p, { by: 'documento' })
    expect(t.columns.map((c) => c.label)).toEqual(['Entrevista A', 'Entrevista B', 'Entrevista C'])
    const row = (id: string) => t.rows.find((r) => r.code.id === id)!
    expect(row(miedo.id).counts).toEqual([1, 1, 0])
    expect(row(trabajo.id).counts).toEqual([1, 1, 0])
    expect(row(emo.id).counts).toEqual([0, 0, 0])
    // tree order: Emociones, Alegría, Miedo, Trabajo
    expect(t.rows.map((r) => [r.code.name, r.depth])).toEqual([
      ['Emociones', 0],
      ['Alegría', 1],
      ['Miedo', 1],
      ['Trabajo', 0],
    ])
    // the quote with two codes counts once in the total of the column
    expect(t.columnTotals).toEqual([2, 2, 0])
  })

  it('with subcodes, the category adds up its children without duplicates', () => {
    const { p, emo } = build()
    const t = codeTable(p, { by: 'documento' }, { includeChildren: true })
    expect(t.rows.find((r) => r.code.id === emo.id)!.counts).toEqual([2, 1, 0])
  })

  it('by document group and by variable value', () => {
    const { p, miedo, zona } = build()
    const g = codeTable(p, { by: 'grupo' })
    expect(g.columns.map((c) => c.label)).toEqual(['Primera ronda'])
    expect(g.rows.find((r) => r.code.id === miedo.id)!.counts).toEqual([2])
    const v = codeTable(p, { by: 'variable', variableId: zona.id })
    expect(v.columns.map((c) => c.label)).toEqual(['Rural', 'Urbana'])
    expect(v.rows.find((r) => r.code.id === miedo.id)!.counts).toEqual([1, 1])
  })

  it('totals per column: overlapping groups and only the chosen codes', () => {
    const { p, A, B, C, miedo, alegria } = build()
    let q = run(p, cmdCreateSet(makeSet('Todos', { sourceIds: [A.id, B.id, C.id] })))
    q = run(q, cmdCreateSet(makeSet('Solo A', { sourceIds: [A.id] })))
    // Same as counting column by column, distinct quotes with at least one code (of the chosen ones, if any are chosen).
    const brute = (t: ReturnType<typeof codeTable>, pick?: Set<string>) =>
      t.columns.map((c) => {
        const set = new Set(c.sourceIds)
        return Object.values(q.selections).filter((s) => s.anchor.kind !== 'whole' && set.has(s.sourceId) && codeIdsOf(q, s).some((k) => !pick || pick.has(k))).length
      })
    const all = codeTable(q, { by: 'grupo' })
    expect(all.columns.map((c) => c.label)).toEqual(['Primera ronda', 'Todos', 'Solo A'])
    expect(all.columnTotals).toEqual([4, 4, 2])
    expect(all.columnTotals).toEqual(brute(all))
    const picked = codeTable(q, { by: 'grupo' }, { codeIds: [miedo.id, alegria.id] })
    expect(picked.columnTotals).toEqual([3, 3, 2])
    expect(picked.columnTotals).toEqual(brute(picked, new Set([miedo.id, alegria.id])))
  })

  it('each cell can be opened and shows exactly what it counts', () => {
    const { p, emo, a1, a2 } = build()
    const t = codeTable(p, { by: 'documento' }, { includeChildren: true })
    const qs = cellQuotes(p, emo.id, t.columns[0], true)
    expect(qs.map((q) => q.id)).toEqual([a1, a2])
    expect(qs.length).toBe(t.rows.find((r) => r.code.id === emo.id)!.counts[0])
  })
})

describe('co-occurrence', () => {
  it('counts the same quote and the overlapping quotes', () => {
    const { p, miedo, trabajo, alegria, a1, b1, b2 } = build()
    const m = cooccurrence(p, [miedo.id, trabajo.id, alegria.id])
    expect(m.totals).toEqual([2, 2, 1])
    const mt = m.cell(0, 1)
    // a1 has both; b1 (Trabajo) and b2 (Miedo) overlap
    expect(mt.n).toBe(2)
    expect(mt.c).toBeCloseTo(2 / (2 + 2 - 2))
    expect(mt.quotes.map((q) => q.id).sort()).toEqual([a1, b1, b2].sort())
    expect(m.cell(1, 0)).toBe(mt) // symmetric
    expect(m.cell(0, 2).n).toBe(0)
    expect(m.cell(0, 0).n).toBe(2)
  })

  it('PDF regions coincide only if they are on the same page and touch', () => {
    expect(overlaps({ kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 10, y2: 10 }, { kind: 'pdf', page: 0, x1: 5, y1: 5, x2: 20, y2: 20 })).toBe(true)
    expect(overlaps({ kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 10, y2: 10 }, { kind: 'pdf', page: 1, x1: 5, y1: 5, x2: 20, y2: 20 })).toBe(false)
    expect(overlaps({ kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 10, y2: 10 }, { kind: 'pdf', page: 0, x1: 10, y1: 0, x2: 20, y2: 10 })).toBe(false)
    expect(overlaps({ kind: 'av', beginMs: 0, endMs: 1000 }, { kind: 'av', beginMs: 999, endMs: 2000 })).toBe(true)
    expect(overlaps({ kind: 'text', start: 0, end: 5 }, { kind: 'whole' })).toBe(false)
  })

  it('a region quote with two codes co-occurs', () => {
    let { p } = build()
    const pdf = { ...makeTextSource({}, 'Informe', ''), kind: 'pdf' as const, text: undefined }
    p = run(p, cmdAddSources([pdf]))
    const x = makeCode('X')
    const y = makeCode('Y')
    p = run(p, cmdCreateCode(x))
    p = run(p, cmdCreateCode(y))
    p = run(p, cmdCreateQuotation(p, {}, pdf.id, { kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 50, y2: 50 }, 'Región 1', [x.id, y.id]))
    expect(cooccurrence(p, [x.id, y.id]).cell(0, 1).n).toBe(1)
  })
})

describe('codebook', () => {
  it('has the path, quotes, documents and groups of each code', () => {
    let { p, miedo } = build()
    p = run(p, cmdCreateSet(makeSet('Afectos', { codeIds: [miedo.id] })))
    const rows = codebook(p)
    const r = rows.find((x) => x.code.id === miedo.id)!
    expect(r).toMatchObject({ path: 'Emociones › Miedo', quotes: 2, documents: 2, groups: ['Afectos'], depth: 1 })
    expect(fullPath(p, miedo)).toBe('Emociones › Miedo')
  })
})

describe('description of the filter', () => {
  it('says in words what is being looked at', async () => {
    const { describeFilter } = await import('./query.ts')
    const { p, miedo, trabajo, A, g, zona } = build()
    expect(describeFilter(p, {})).toBe('All quotes')
    expect(describeFilter(p, { codeIds: [miedo.id] })).toBe('Quotes with the code Miedo')
    expect(describeFilter(p, { codeIds: [miedo.id, trabajo.id], codeMode: 'all', includeChildren: true })).toBe(
      'Quotes with all the codes Miedo, Trabajo (and subcodes)',
    )
    expect(describeFilter(p, { sourceIds: [A.id], setIds: [g.id], variable: { variableId: zona.id, value: 'Rural' }, text: ' miedo ' })).toBe(
      'Quotes in Entrevista A · in the group Primera ronda · Zona = Rural · containing “miedo”',
    )
  })
})

describe('without codes (negation)', () => {
  it('removes the quotes with any of the codes, with or without subcodes', () => {
    const { p, emo, miedo, trabajo, a1, a2, b1, b2, c1 } = build()
    // quotes without a code still appear
    expect(filterQuotes(p, { excludeCodeIds: [trabajo.id] }).map((q) => q.id)).toEqual([a2, b2, c1])
    // Emociones has no quotes of its own: without subcodes it removes nothing
    expect(filterQuotes(p, { excludeCodeIds: [emo.id] }).map((q) => q.id)).toEqual([a1, a2, b1, b2, c1])
    expect(filterQuotes(p, { excludeCodeIds: [emo.id], includeChildren: true }).map((q) => q.id)).toEqual([b1, c1])
    // combined with a code: Trabajo but not Miedo
    expect(filterQuotes(p, { codeIds: [trabajo.id], excludeCodeIds: [miedo.id] }).map((q) => q.id)).toEqual([b1])
  })
})

describe('relation with another code (proximity)', () => {
  /**
   * A document of 3,000 characters. Codes: Contexto › Familia, Tema, Otro.
   *   antes  [0, 50)       Tema
   *   grande [100, 600)    Familia
   *   adentro [200, 300)   Tema
   *   cruza  [550, 700)    Tema
   *   cerca  [900, 1000)   Tema, Otro
   *   lejos  [1200, 1300)  Tema
   *   propia [2000, 2100)  Tema, Familia  ← it would be related to itself
   * Plus a quote of Familia in another document, at the same positions as "grande": it does not count.
   */
  function prox() {
    let p = newProject('Proximidad')
    const D = makeTextSource({}, 'Larga', 'x'.repeat(3000))
    const E = makeTextSource({}, 'Otra', 'x'.repeat(3000))
    p = run(p, cmdAddSources([D, E]))
    const contexto = makeCode('Contexto')
    const familia = makeCode('Familia', contexto.id)
    const tema = makeCode('Tema')
    const otro = makeCode('Otro')
    for (const c of [contexto, familia, tema, otro]) p = run(p, cmdCreateCode(c))
    const names = new Map<string, string>()
    const q = (src: typeof D, name: string, start: number, end: number, codes: string[]) => {
      const cmd = cmdCreateTextQuotation(p, {}, src.id, start, end, codes)
      p = run(p, cmd)
      names.set(cmd.quotationId, name)
    }
    q(D, 'antes', 0, 50, [tema.id])
    q(D, 'grande', 100, 600, [familia.id])
    q(D, 'adentro', 200, 300, [tema.id])
    q(D, 'cruza', 550, 700, [tema.id])
    q(D, 'cerca', 900, 1000, [tema.id, otro.id])
    q(D, 'lejos', 1200, 1300, [tema.id])
    q(D, 'propia', 2000, 2100, [tema.id, familia.id])
    q(E, 'otro-doc', 100, 600, [familia.id])
    const find = (f: QuoteFilter) => filterQuotes(p, f).map((x) => names.get(x.id))
    return { p, D, E, contexto, familia, tema, otro, find }
  }

  it('overlaps: they intersect, without counting itself', () => {
    const { familia, tema, find } = prox()
    // "propia" has Tema and Familia, but does not overlap another quote of Familia
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'superpone' } })).toEqual(['adentro', 'cruza'])
  })

  it('is inside / contains', () => {
    const { familia, tema, find } = prox()
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'dentro' } })).toEqual(['adentro'])
    // "propia" contains itself, but that does not count; the one in another document does not count either
    expect(find({ codeIds: [familia.id], near: { codeIds: [tema.id], relation: 'contiene' } })).toEqual(['grande'])
  })

  it('is near: they do not overlap and the gap is not over the distance', () => {
    const { familia, tema, find } = prox()
    // antes: 50 characters; cerca: 300; lejos: 600 (outside the default 500)
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'cerca' } })).toEqual(['antes', 'cerca'])
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'cerca', distance: 600 } })).toEqual(['antes', 'cerca', 'lejos'])
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'cerca', distance: 49 } })).toEqual([])
  })

  it('comes before / after', () => {
    const { familia, tema, find } = prox()
    // all end before "propia" starts, except itself (it is not compared with itself)
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'antes' } })).toEqual(['antes', 'adentro', 'cruza', 'cerca', 'lejos'])
    // "propia" does come after "grande"; "cruza" starts before "grande" ends
    expect(find({ codeIds: [tema.id], near: { codeIds: [familia.id], relation: 'despues' } })).toEqual(['cerca', 'lejos', 'propia'])
  })

  it('respects subcodes and combines with "all at once" and with negation', () => {
    const { contexto, familia, tema, otro, find } = prox()
    // Contexto has no quotes of its own: it only counts with its subcodes
    expect(find({ codeIds: [tema.id], near: { codeIds: [contexto.id], relation: 'dentro' } })).toEqual([])
    expect(find({ codeIds: [tema.id], includeChildren: true, near: { codeIds: [contexto.id], relation: 'dentro' } })).toEqual(['adentro'])
    expect(find({ codeIds: [tema.id, otro.id], codeMode: 'all', includeChildren: true, near: { codeIds: [contexto.id], relation: 'cerca' } })).toEqual(['cerca'])
    expect(find({ codeIds: [tema.id], excludeCodeIds: [otro.id], near: { codeIds: [familia.id], relation: 'cerca' } })).toEqual(['antes'])
    // without codes in the relation, it does not filter
    expect(find({ codeIds: [otro.id], near: { codeIds: [], relation: 'antes' } })).toEqual(['cerca'])
  })

  it('in the test interviews: only quotes of the same document and never with itself', () => {
    const { p, miedo, trabajo, alegria, a2, b2 } = build()
    // a1 has Miedo and Trabajo, but does not overlap another quote of Trabajo; b2 does (with b1)
    expect(filterQuotes(p, { codeIds: [miedo.id], near: { codeIds: [trabajo.id], relation: 'superpone' } }).map((q) => q.id)).toEqual([b2])
    // a2 starts 1 character after a1 ends
    expect(filterQuotes(p, { codeIds: [alegria.id], near: { codeIds: [trabajo.id], relation: 'cerca' } }).map((q) => q.id)).toEqual([a2])
    expect(filterQuotes(p, { codeIds: [alegria.id], near: { codeIds: [trabajo.id], relation: 'cerca', distance: 0 } }).map((q) => q.id)).toEqual([])
  })

  it('regions of PDF, of images, audio and transcripts', () => {
    const pdf = (page: number, x1: number, y1: number, x2: number, y2: number): Anchor => ({ kind: 'pdf', page, x1, y1, x2, y2 })
    const big = pdf(1, 0, 0, 100, 100)
    expect(relates(pdf(1, 10, 10, 20, 20), big, 'dentro')).toBe(true)
    expect(relates(big, pdf(1, 10, 10, 20, 20), 'contiene')).toBe(true)
    expect(relates(pdf(2, 10, 10, 20, 20), big, 'dentro')).toBe(false) // another page
    expect(relates(pdf(1, 90, 90, 120, 120), big, 'superpone')).toBe(true)
    expect(relates(pdf(1, 90, 90, 120, 120), big, 'dentro')).toBe(false)
    // near: same page or the adjacent one, without overlapping
    expect(relates(pdf(1, 200, 0, 300, 50), big, 'cerca')).toBe(true)
    expect(relates(pdf(2, 0, 0, 10, 10), big, 'cerca')).toBe(true)
    expect(relates(pdf(3, 0, 0, 10, 10), big, 'cerca')).toBe(false)
    expect(relates(pdf(1, 10, 10, 20, 20), big, 'cerca')).toBe(false)
    // before/after: by page and, on the same page, from top to bottom (in PDF y grows upwards)
    expect(relates(pdf(0, 0, 0, 10, 10), big, 'antes')).toBe(true)
    expect(relates(pdf(1, 0, 150, 10, 200), big, 'antes')).toBe(true)
    expect(relates(pdf(1, 0, 150, 10, 200), big, 'despues')).toBe(false)
    expect(relates(big, pdf(1, 0, 150, 10, 200), 'despues')).toBe(true)
    // image: y from the top
    const img = (x1: number, y1: number, x2: number, y2: number): Anchor => ({ kind: 'picture', x1, y1, x2, y2 })
    expect(relates(img(10, 10, 20, 20), img(0, 0, 50, 50), 'dentro')).toBe(true)
    expect(relates(img(0, 0, 50, 50), img(0, 60, 50, 90), 'antes')).toBe(true)
    expect(relates(img(0, 60, 50, 90), img(0, 0, 50, 50), 'despues')).toBe(true)
    expect(relates(img(0, 60, 50, 90), img(0, 0, 50, 50), 'cerca')).toBe(true)
    // audio/video in milliseconds, "near" is 30 s by default
    const av = (beginMs: number, endMs: number): Anchor => ({ kind: 'av', beginMs, endMs })
    expect(relates(av(0, 1000), av(500, 2000), 'superpone')).toBe(true)
    expect(relates(av(1000, 1500), av(500, 2000), 'dentro')).toBe(true)
    expect(relates(av(0, 1000), av(31_001, 40_000), 'cerca')).toBe(false)
    expect(relates(av(0, 1000), av(31_000, 40_000), 'cerca')).toBe(true) // exactly 30 s
    expect(relates(av(0, 1000), av(20_000, 40_000), 'cerca')).toBe(true)
    expect(relates(av(0, 1000), av(31_001, 40_000), 'cerca', { distanceMs: 31_000 })).toBe(true)
    expect(relates(av(0, 1000), av(1000, 2000), 'antes')).toBe(true)
    // transcripts: characters, and only inside the same transcript
    const tr = (transcriptId: string, start: number, end: number): Anchor => ({ kind: 'transcript', transcriptId, start, end })
    expect(relates(tr('t1', 10, 20), tr('t1', 0, 50), 'dentro')).toBe(true)
    expect(relates(tr('t1', 10, 20), tr('t2', 0, 50), 'dentro')).toBe(false)
    // different media or whole document: never
    expect(relates({ kind: 'text', start: 0, end: 10 }, av(0, 10), 'superpone')).toBe(false)
    expect(relates({ kind: 'whole' }, { kind: 'whole' }, 'superpone')).toBe(false)
  })

  it('a PDF region is related to another one of the same document, not to itself', () => {
    let p = newProject('PDF')
    const doc = { ...makeTextSource({}, 'Informe', ''), kind: 'pdf' as const, text: undefined }
    p = run(p, cmdAddSources([doc]))
    const x = makeCode('X')
    const y = makeCode('Y')
    p = run(p, cmdCreateCode(x))
    p = run(p, cmdCreateCode(y))
    const add = (anchor: Anchor, codes: string[]) => {
      const cmd = cmdCreateQuotation(p, {}, doc.id, anchor, 'Región', codes)
      p = run(p, cmd)
      return cmd.quotationId
    }
    add({ kind: 'pdf', page: 0, x1: 0, y1: 0, x2: 100, y2: 100 }, [y.id])
    const inner = add({ kind: 'pdf', page: 0, x1: 10, y1: 10, x2: 20, y2: 20 }, [x.id])
    add({ kind: 'pdf', page: 4, x1: 10, y1: 10, x2: 20, y2: 20 }, [x.id, y.id])
    expect(filterQuotes(p, { codeIds: [x.id], near: { codeIds: [y.id], relation: 'dentro' } }).map((q) => q.id)).toEqual([inner])
  })

  it('the description says the negation and the relation in words', () => {
    const { p, miedo, trabajo, alegria } = build()
    expect(describeFilter(p, { codeIds: [miedo.id], excludeCodeIds: [trabajo.id] })).toBe('Quotes with the code Miedo · without the code Trabajo')
    expect(describeFilter(p, { excludeCodeIds: [trabajo.id, alegria.id], includeChildren: true })).toBe('Quotes without the codes Trabajo, Alegría (or their subcodes)')
    expect(describeFilter(p, { codeIds: [miedo.id], near: { codeIds: [trabajo.id], relation: 'superpone' } })).toBe(
      'Quotes with the code Miedo · overlapping quotes with Trabajo',
    )
    expect(describeFilter(p, { near: { codeIds: [trabajo.id, alegria.id], relation: 'cerca', distance: 200 } })).toBe(
      'Quotes near quotes with Trabajo or Alegría, 200 characters apart or less',
    )
    expect(describeFilter(p, { near: { codeIds: [trabajo.id], relation: 'dentro' } })).toBe('Quotes inside quotes with Trabajo')
    expect(describeFilter(p, { near: { codeIds: [trabajo.id], relation: 'despues' } })).toBe('Quotes that come after quotes with Trabajo')
    // a relation without codes does not say anything yet
    expect(describeFilter(p, { near: { codeIds: [], relation: 'antes' } })).toBe('All quotes')
  })
})

describe('filter with things that no longer exist', () => {
  it('with nothing deleted returns the same filter', () => {
    const { p, miedo, A, g, zona } = build()
    const f: QuoteFilter = { codeIds: [miedo.id], sourceIds: [A.id], setIds: [g.id], variable: { variableId: zona.id, value: 'Rural' }, authorId: '' }
    expect(pruneFilter(p, f)).toBe(f)
  })

  it('a removed person stops filtering (it used to give 0 quotes)', () => {
    let { p } = build()
    const add = cmdAddUser(p, 'Ana')!
    p = run(p, add)
    const f: QuoteFilter = { authorId: add.userId }
    expect(pruneFilter(p, f)).toBe(f)
    p = run(p, cmdRemoveUser(p, add.userId))
    expect(pruneFilter(p, f).authorId).toBeUndefined()
    expect(filterQuotes(p, pruneFilter(p, f))).toHaveLength(5)
    expect(pruneFilter(p, { authorId: '' }).authorId).toBe('') // "no author" is always valid
  })

  it('removes deleted codes, documents, groups and variables and keeps the rest', () => {
    let { p, miedo, trabajo, A, B, g, zona } = build()
    p = run(p, cmdDeleteCode(p, miedo.id))
    p = run(p, cmdDeleteSource(p, A.id))
    p = run(p, cmdDeleteSet(p, g.id))
    p = run(p, cmdDeleteVariable(p, zona.id))
    const f = pruneFilter(p, {
      codeIds: [miedo.id, trabajo.id],
      excludeCodeIds: [miedo.id],
      near: { codeIds: [miedo.id], relation: 'cerca' },
      sourceIds: [A.id, B.id],
      setIds: [g.id],
      variable: { variableId: zona.id, value: 'Rural' },
    })
    expect(f.codeIds).toEqual([trabajo.id])
    expect(f.excludeCodeIds).toEqual([])
    expect(f.near).toEqual({ codeIds: [], relation: 'cerca' })
    expect(f.sourceIds).toEqual([B.id])
    expect(f.setIds).toEqual([])
    expect(f.variable).toBeUndefined()
  })
})
