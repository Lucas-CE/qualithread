import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { cmdAddSources, cmdAutoCode, cmdCreateCode, cmdCreateTextQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { applyOps } from '../store/ops.ts'
import { loadProject, saveProject } from '../store/persist.ts'
import { nodeDb, run, snapshot, undo } from '../store/testkit.ts'
import { alreadyCoded, findHits, foldAligned, joinPrintedLines, parseTerms, searchTexts, unitAround } from './autocode.ts'
import { isEnglish, STOPWORDS, STOPWORDS_EN, wordFrequencies } from './words.ts'

const A = `P: ¿Cómo describiría su semana?
R: Mucho estrés. La carga laboral es alta y el Estrés no me deja dormir. Igual me gusta enseñar.
P: ¿Y el apoyo?
R: El director apoya poco; los colegas sí apoyan harto.`
const B = `R: No siento estrés, pero la carga laboral aumentó con las reuniones.`

async function setup() {
  const db = nodeDb()
  let p = newProject('Auto')
  await saveProject(db, p, 'nuevo')
  const a = makeTextSource({}, 'Entrevista A', A)
  const b = makeTextSource({}, 'Entrevista B', B)
  p = await run(db, p, cmdAddSources([a, b]))
  const estres = makeCode('Estrés')
  p = await run(db, p, cmdCreateCode(estres))
  return { db, p, a, b, estres }
}
const reload = async (db: ReturnType<typeof nodeDb>) => (await loadProject(db)).project
const textOf = (p: ReturnType<typeof newProject>, h: { sourceId: string; start: number; end: number }) => p.sources[h.sourceId].text!.slice(h.start, h.end)

describe('text of a PDF', () => {
  const pdf = `Report
We were tired of the long hours and the messages kept
coming at night. Paying for the nursery took half of
my salary.
My boss said that family comes first and she meant it,
which helped.`
  const at = (term: string, unit: 'oracion' | 'parrafo') => {
    const i = pdf.indexOf(term)
    const [s, e] = unitAround(joinPrintedLines(pdf), i, i + term.length, unit)
    return pdf.slice(s, e).replace(/\n/g, ' ')
  }
  it('a sentence or a paragraph is not cut at the end of the printed line', () => {
    expect(joinPrintedLines(pdf)).toHaveLength(pdf.length)
    expect(at('nursery', 'oracion')).toBe('Paying for the nursery took half of my salary.')
    expect(at('messages', 'oracion')).toBe('We were tired of the long hours and the messages kept coming at night.')
    expect(at('family', 'parrafo')).toBe('My boss said that family comes first and she meant it, which helped.')
  })
})

describe('auto-coding', () => {
  it('the search box finds text that is not coded, without accents and at most twice per document', async () => {
    const { p, a, b } = await setup()
    const hits = searchTexts(p, 'ESTRES', 6)
    expect(hits.map((h) => textOf(p, h))).toEqual(['estrés', 'Estrés', 'estrés'])
    expect(hits.map((h) => h.sourceId)).toEqual([a.id, a.id, b.id])
    expect(searchTexts(p, 'estres', 1)).toHaveLength(1)
    expect(searchTexts(p, 'vacaciones', 6)).toEqual([])
    expect(searchTexts(p, '  ', 6)).toEqual([])
  })

  it('normalizes without changing positions and separates terms', () => {
    expect(foldAligned('Estrés Ñandú')).toBe('estres nandu')
    expect(foldAligned('Estrés').length).toBe('Estrés'.length)
    expect(parseTerms(' estrés,  Carga laboral ;estres\napoyo ')).toEqual(['carga laboral', 'estres', 'apoyo'])
    // a single letter (e.g. half typed) does not count: it would match every "R:" in a transcript
    expect(parseTerms('cansancio, r')).toEqual(['cansancio'])
  })

  it('finds the word, the sentence or the paragraph, ignoring accents and case', async () => {
    const { p } = await setup()
    const words = findHits(p, { terms: 'estres', unit: 'palabra' })
    expect(words.map((h) => textOf(p, h))).toEqual(['estrés', 'Estrés', 'estrés'])
    const sentences = findHits(p, { terms: 'estrés', unit: 'oracion' })
    expect(sentences.map((h) => textOf(p, h))).toEqual([
      'R: Mucho estrés.',
      'La carga laboral es alta y el Estrés no me deja dormir.',
      'R: No siento estrés, pero la carga laboral aumentó con las reuniones.',
    ])
    // two matches in the same paragraph are a single passage
    const paras = findHits(p, { terms: 'estrés', unit: 'parrafo' })
    expect(paras.map((h) => textOf(p, h))).toEqual([
      'R: Mucho estrés. La carga laboral es alta y el Estrés no me deja dormir. Igual me gusta enseñar.',
      'R: No siento estrés, pero la carga laboral aumentó con las reuniones.',
    ])
    expect(paras[0].matches).toHaveLength(2)
  })

  it('whole word or part of a word; several terms and phrases', async () => {
    const { p, b } = await setup()
    expect(findHits(p, { terms: 'apoy', unit: 'palabra' }).map((h) => textOf(p, h))).toEqual(['apoyo', 'apoya', 'apoyan'])
    expect(findHits(p, { terms: 'apoy', unit: 'palabra', wholeWord: true })).toEqual([])
    const multi = findHits(p, { terms: 'carga  laboral, reuniones', unit: 'palabra', wholeWord: true, sourceIds: [b.id] })
    expect(multi.map((h) => textOf(p, h))).toEqual(['carga laboral', 'reuniones'])
  })

  it('the sentence is not cut at marks inside the phrase and keeps closing quotation marks', () => {
    const t = 'Dijo: «estoy cansado.» Después se fue. ¿Por qué? No sé'
    const i = t.indexOf('cansado')
    expect(t.slice(...unitAround(t, i, i + 7, 'oracion'))).toBe('Dijo: «estoy cansado.»')
    const j = t.indexOf('sé')
    expect(t.slice(...unitAround(t, j, j + 2, 'oracion'))).toBe('No sé')
    const en = 'She said: “I’m tired.” Then she left. ‘Why?’ I don’t know'
    const k = en.indexOf('tired')
    expect(en.slice(...unitAround(en, k, k + 5, 'oracion'))).toBe('She said: “I’m tired.”')
    const w = en.indexOf('Why')
    expect(en.slice(...unitAround(en, w, w + 3, 'oracion'))).toBe('‘Why?’')
  })

  it('straight and curly apostrophes are the same when searching', () => {
    const s = makeTextSource({}, 'Interview A', 'I don’t sleep. I don\'t eat.')
    const p = applyOps(newProject('x'), cmdAddSources([s])!.do)
    expect(findHits(p, { terms: "don't", unit: 'palabra' }).map((h) => textOf(p, h))).toEqual(['don’t', "don't"])
    expect(findHits(p, { terms: 'don’t', unit: 'palabra', wholeWord: true })).toHaveLength(2)
  })

  it('codes everything in a single step, without duplicating existing quotes, and undoes it whole', async () => {
    const { db, p: p0, a, estres } = await setup()
    // there is already a quote identical to the first sentence (without a code) and another one already coded
    const first = findHits(p0, { terms: 'estrés', unit: 'oracion' })
    let p = await run(db, p0, cmdCreateTextQuotation(p0, {}, a.id, first[0].start, first[0].end, []))
    p = await run(db, p, cmdCreateTextQuotation(p, {}, a.id, first[1].start, first[1].end, [estres.id]))
    const before = p
    const hits = findHits(p, { terms: 'estrés', unit: 'oracion' })
    expect(hits.map((h) => alreadyCoded(p, h, estres.id))).toEqual([false, true, false])
    const cmd = cmdAutoCode(p, {}, hits, estres.id, 'estrés')!
    expect([cmd.created, cmd.added, cmd.skipped]).toEqual([1, 1, 1])
    expect(cmd.label).toBe('Auto-code “estrés” with Estrés (2 quotes)')
    p = await run(db, p, cmd)
    expect(Object.keys(p.selections)).toHaveLength(3)
    expect(hits.every((h) => alreadyCoded(p, h, estres.id))).toBe(true)
    expect(snapshot(await reload(db))).toEqual(snapshot(p))
    // repeating it does nothing
    expect(cmdAutoCode(p, {}, hits, estres.id, 'estrés')).toBeNull()
    expect(snapshot(await undo(db, p, cmd))).toEqual(snapshot(before))
  })

  it('can create the code in the same step', async () => {
    const { db, p: p0 } = await setup()
    const apoyo = makeCode('Apoyo')
    const hits = findHits(p0, { terms: 'apoy', unit: 'oracion' })
    const cmd = cmdAutoCode(p0, {}, hits, apoyo.id, 'apoy', apoyo)!
    const p = await run(db, p0, cmd)
    expect(p.codes[apoyo.id].name).toBe('Apoyo')
    expect(Object.values(p.codings).filter((c) => c.codeId === apoyo.id)).toHaveLength(2)
    expect(snapshot(await undo(db, p, cmd))).toEqual(snapshot(p0))
  })
})

describe('word frequency', () => {
  it('counts ignoring accents and case, without stop words, and in how many documents', async () => {
    const { p, b } = await setup()
    const w = wordFrequencies(p)
    const get = (x: string) => w.find((r) => r.word === x)
    expect(get('estrés')).toEqual({ word: 'estrés', n: 3, docs: 2 })
    expect(get('carga')).toEqual({ word: 'carga', n: 2, docs: 2 })
    expect(w.some((r) => STOPWORDS.has(r.word))).toBe(false)
    expect(w[0].n).toBeGreaterThanOrEqual(w[w.length - 1].n)
    expect(wordFrequencies(p, { sourceIds: [b.id] }).find((r) => r.word === 'estrés')?.n).toBe(1)
    expect(wordFrequencies(p, { exclude: ['Estres'] }).some((r) => r.word === 'estrés')).toBe(false)
  })

  it('can count only inside the quotes of a code', async () => {
    const { db, p: p0, a, estres } = await setup()
    const s = A.indexOf('La carga')
    const p = await run(db, p0, cmdCreateTextQuotation(p0, {}, a.id, s, s + 'La carga laboral es alta'.length, [estres.id]))
    expect(wordFrequencies(p, { codeIds: [estres.id] }).map((r) => r.word)).toEqual(['alta', 'carga', 'laboral'])
  })

  it('each document uses the stop words of its own language', () => {
    const es = makeTextSource({}, 'Entrevista', 'El once de marzo la escuela cerró y era por el agua. No sé qué pasó con los niños.')
    const en = makeTextSource({}, 'Interview', 'P: My son was sick and I don’t sleep. I don\'t think the school knows about my son, you know.')
    const p = applyOps(newProject('x'), cmdAddSources([es, en])!.do)
    expect(isEnglish(es.text!)).toBe(false)
    expect(isEnglish(en.text!)).toBe(true)
    const words = wordFrequencies(p).map((r) => r.word)
    // "son" is a stop word in Spanish and "once" in English: each one counts in the other language.
    expect(wordFrequencies(p).find((r) => r.word === 'son')).toEqual({ word: 'son', n: 2, docs: 1 })
    expect(words).toContain('once')
    expect(wordFrequencies(p, { sourceIds: [en.id] }).some((r) => STOPWORDS_EN.has(r.word.replace('’', "'")))).toBe(false)
    expect(wordFrequencies(p, { sourceIds: [en.id], keepStopwords: true }).find((r) => /^don.t$/.test(r.word))?.n).toBe(2)
  })
})
