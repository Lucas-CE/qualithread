import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DOMParser } from '@xmldom/xmldom'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { applyOps, type Command } from '../store/ops.ts'
import { cmdAddSources, cmdAddUser, cmdCreateCode, cmdCreateMemo, cmdCreateTextQuotation, cmdRemoveUser, cmdUpdateMemo, makeCode, makeTextSource, newId } from '../store/commands.ts'
import { csv, docx, xlsx, xmlText } from './office.ts'
import { codeTable, cooccurrence, filterQuotes } from './query.ts'
import { withNumbers } from '../store/numbers.ts'
import { quoteRefs } from './quoteRefs.ts'
import { authorNote, codebookDoc, codebookSheet, codeTableDoc, codeTableSheet, coocSheet, memosDoc, quotesByCodeDoc, quotesDoc, quotesSheet, reportFileName } from './reports.ts'

/** Reads each XML in the ZIP and fails if any is malformed. */
async function parts(bytes: Uint8Array): Promise<Record<string, string>> {
  const z = await JSZip.loadAsync(bytes)
  const out: Record<string, string> = {}
  for (const name of Object.keys(z.files)) {
    if (z.files[name].dir) continue
    const text = await z.files[name].async('string')
    const errors: string[] = []
    new DOMParser({ onError: (level, msg) => level !== 'warning' && errors.push(msg) }).parseFromString(text, 'text/xml')
    expect(errors, `${name} malformed`).toEqual([])
    out[name] = text
  }
  return out
}

function sample() {
  let p = newProject('Tesis <docentes> & "rurales"')
  const run = (cmd: Command | null) => (p = applyOps(p, cmd!.do))
  const A = makeTextSource({}, 'Entrevista A', 'Tengo miedo al despido.\u0001\nMe alegra mi equipo.')
  run(cmdAddSources([A]))
  const miedo = makeCode('Miedo')
  const alegria = makeCode('Alegría')
  run(cmdCreateCode({ ...miedo, description: 'Temor a perder el trabajo.\nIncluye amenazas.' }))
  run(cmdCreateCode(alegria))
  const q = (text: string, codes: string[]) => {
    const start = A.text!.indexOf(text)
    run(cmdCreateTextQuotation(p, {}, A.id, start, start + text.length, codes))
  }
  q('Tengo miedo al despido.', [miedo.id])
  q('Me alegra mi equipo.', [alegria.id, miedo.id])
  const memo = cmdCreateMemo({}, 'Primeras ideas')
  run(memo)
  run(cmdUpdateMemo(p, memo.noteId, { text: 'Párrafo uno.\n\nPárrafo dos.' }))
  return { p, miedo, alegria }
}

describe('Office files', () => {
  it('escapes XML and removes control characters', () => {
    expect(xmlText('a<b>&"c"\u0001\u0007\td')).toBe('a&lt;b&gt;&amp;&quot;c&quot;\td')
  })

  it('Excel: well-formed sheets, valid names, numbers as numbers', async () => {
    const bytes = await xlsx([
      { name: 'Libro: [códigos]?', rows: [['Código', 'Citas'], ['Miedo', 2], ['Con "comillas" & <signos>', 0]] },
      { name: 'libro: [códigos]?', rows: [['x']] },
      { name: 'Un nombre de hoja larguísimo que pasa los 31 caracteres', rows: [] },
    ])
    const x = await parts(bytes)
    expect(x['xl/workbook.xml']).toContain('name="Libro   códigos"')
    expect(x['xl/workbook.xml']).toContain('name="libro   códigos 2"') // not repeated (Excel ignores case)
    expect(x['xl/workbook.xml']).toContain('name="Un nombre de hoja larguísimo qu"')
    expect(x['xl/worksheets/sheet1.xml']).toContain('<c r="B2"><v>2</v></c>')
    expect(x['xl/worksheets/sheet1.xml']).toContain('Con &quot;comillas&quot; &amp; &lt;signos&gt;')
    expect(x['xl/worksheets/sheet1.xml']).toContain('state="frozen"')
  })

  it('CSV with quotation marks, BOM and the separator of each language: comma in English, semicolon in Spanish', () => {
    expect(csv([['a,b', 'c"d', 3], ['line\nnew', null, 'x;y']])).toBe('﻿"a,b","c""d",3\r\n"line\nnew",,x;y\r\n')
    expect(csv([['a;b', 'c"d', 3], ['línea\nnueva', null, '']], ';')).toBe('﻿"a;b";"c""d";3\r\n"línea\nnueva";;\r\n')
  })

  it('Word: well-formed document with headings, quotes and tables', async () => {
    const bytes = await docx(
      [
        { t: 'title', text: 'Informe & <prueba>' },
        { t: 'h1', text: 'Código' },
        { t: 'quote', text: 'línea 1\nlínea 2' },
        { t: 'table', rows: [['a', 'b'], ['1']] },
      ],
      'Informe',
    )
    const x = await parts(bytes)
    const doc = x['word/document.xml']
    expect(doc).toContain('Informe &amp; &lt;prueba&gt;')
    expect(doc).toContain('<w:pStyle w:val="Quote"/>')
    expect(doc).toContain('<w:br/>')
    expect(doc.match(/<w:tc>/g)).toHaveLength(4) // the short row is filled in
    expect(x['word/styles.xml']).toContain('w:styleId="Heading1"')
  })

  it('Word: a quote stays on the same page as the line that says who said it', async () => {
    const bytes = await docx(
      [
        { t: 'p', text: 'before' },
        { t: 'quote', text: 'in a chapter' },
        { t: 'source', text: 'Ana' },
        { t: 'meta', text: 'Quote 1:1' },
        { t: 'quote', text: 'in a report' },
        { t: 'meta', text: 'a date' },
        { t: 'p', text: 'after' },
      ],
      'Report',
    )
    const doc = (await parts(bytes))['word/document.xml']
    const kept = [...doc.matchAll(/<w:p>(.*?)<\/w:p>/g)].filter((m) => m[1].includes('<w:keepNext/>')).map((m) => m[1].replace(/<[^>]+>/g, ''))
    expect(kept).toEqual(['in a chapter', 'Quote 1:1'])
  })
})

describe('reports', () => {
  it('codebook, quotes, tables and memos come out complete', async () => {
    const { p, miedo, alegria } = sample()
    const quotes = filterQuotes(p, {})
    const cb = codebookSheet(p)
    expect(cb.rows).toEqual([
      ['Code', 'Path', 'Definition', 'Quotes', 'Documents', 'Groups', 'Color'],
      ['Alegría', 'Alegría', '', 1, 1, '', ''],
      ['Miedo', 'Miedo', 'Temor a perder el trabajo.\nIncluye amenazas.', 2, 1, '', ''],
    ])
    const qs = quotesSheet(p, quotes)
    expect(qs.rows[1]).toEqual(['Entrevista A', 'paragraph 1', 'Tengo miedo al despido.', 'Miedo', ''])
    expect(qs.rows[2][3]).toBe('Alegría; Miedo')

    const byCode = quotesByCodeDoc(p, [miedo.id, alegria.id], quotes)
    const texts = byCode.map((b) => ('text' in b ? b.text : ''))
    expect(texts).toContain('Miedo')
    expect(texts.filter((t) => t === 'Me alegra mi equipo.')).toHaveLength(2) // appears under both codes
    expect(texts).toContain('Entrevista A · paragraph 2 · also: Alegría')

    const t = codeTable(p, { by: 'documento' })
    expect(codeTableSheet(t, 'Códigos × documentos').rows.at(-1)).toEqual(['Total quotes', 2, null])
    const m = cooccurrence(p, [miedo.id, alegria.id])
    expect(coocSheet(m, false).rows).toEqual([
      ['', 'Miedo', 'Alegría'],
      ['Miedo (2)', null, 1],
      ['Alegría (1)', 1, null],
    ])
    expect(coocSheet(m, true).rows[1]).toEqual(['Miedo (2)', null, 0.5])

    const memos = memosDoc(p).map((b) => ('text' in b ? b.text : ''))
    expect(memos).toContain('Párrafo uno.')
    expect(memos).toContain('Párrafo dos.')

    // all of them can be written as valid files
    for (const blocks of [codebookDoc(p), byCode, quotesDoc(p, quotes), codeTableDoc(p, t, 'Tabla'), memosDoc(p)]) await parts(await docx(blocks))
    await parts(await xlsx([cb, qs, codeTableSheet(t, 'Tabla'), coocSheet(m, false)]))

    expect(reportFileName(p, 'Libro de códigos', 'docx')).toBe('Tesis docentes & rurales - Libro de códigos.docx')

    // To check by hand with Word, Pages or textutil: OFFICE_OUT=/path npx vitest run office
    const dir = process.env.OFFICE_OUT
    if (dir) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'libro.docx'), await docx(codebookDoc(p)))
      writeFileSync(join(dir, 'citas.docx'), await docx(byCode))
      writeFileSync(join(dir, 'tabla.docx'), await docx(codeTableDoc(p, t, 'Tabla')))
      writeFileSync(join(dir, 'analisis.xlsx'), await xlsx([cb, qs, codeTableSheet(t, 'Tabla'), coocSheet(m, false)]))
    }
  })
})

describe('authors in the reports', () => {
  /** Ana creates two quotes; Beto also puts "Miedo" on the second one; a third quote has no author. */
  function withCoders() {
    let p = newProject('Dos codificadores')
    const run = (cmd: Command | null) => (p = applyOps(p, cmd!.do))
    const ana = cmdAddUser(p, 'Ana')!
    run(ana)
    const beto = cmdAddUser(p, 'Beto')!
    run(beto)
    const A = makeTextSource({}, 'Entrevista A', 'Tengo miedo al despido.\nMe alegra mi equipo.\nNada más.')
    run(cmdAddSources([A]))
    const miedo = makeCode('Miedo')
    const alegria = makeCode('Alegría')
    run(cmdCreateCode(miedo))
    run(cmdCreateCode(alegria))
    const q = (text: string, codes: string[], userId?: string) => {
      const start = A.text!.indexOf(text)
      const cmd = cmdCreateTextQuotation(p, { userId }, A.id, start, start + text.length, codes)
      run(cmd)
      return cmd.quotationId
    }
    const q1 = q('Tengo miedo al despido.', [miedo.id], ana.userId)
    const q2 = q('Me alegra mi equipo.', [alegria.id], ana.userId)
    run({ label: 'Traer', do: [{ op: 'putCoding', c: { id: newId(), codeId: miedo.id, selectionId: q2, createdBy: beto.userId } }], undo: [] })
    const q3 = q('Nada más.', [alegria.id])
    run(cmdCreateMemo({ userId: beto.userId }, 'Idea de Beto', q2))
    return { p, ana: ana.userId, beto: beto.userId, miedo, alegria, q1, q2, q3 }
  }

  it('Word: each quote with its author and who else coded it, only if more than one person codes', async () => {
    const { p, ana, beto, miedo, alegria, q1, q2, q3 } = withCoders()
    expect(authorNote(p, p.selections[q1])).toBe('by Ana')
    expect(authorNote(p, p.selections[q2])).toBe('by Ana, also coded by Beto')
    expect(authorNote(p, p.selections[q2], miedo.id)).toBe('by Ana, coded by Beto')
    expect(authorNote(p, p.selections[q2], alegria.id)).toBe('by Ana')
    expect(authorNote(p, p.selections[q3])).toBe('')

    const quotes = filterQuotes(p, {})
    const byCode = quotesByCodeDoc(p, [miedo.id, alegria.id], quotes).map((b) => ('text' in b ? b.text : ''))
    expect(byCode).toContain('Entrevista A · paragraph 1 · by Ana')
    expect(byCode).toContain('Entrevista A · paragraph 2 · by Ana, coded by Beto · also: Alegría')
    expect(byCode).toContain('Entrevista A · paragraph 2 · by Ana · also: Miedo')
    expect(byCode).toContain('Entrevista A · paragraph 3')
    const list = quotesDoc(p, quotes).map((b) => ('text' in b ? b.text : ''))
    expect(list).toContain('paragraph 2 · Alegría, Miedo · by Ana, also coded by Beto')
    expect(memosDoc(p).map((b) => ('text' in b ? b.text : ''))).toContainEqual(expect.stringContaining('by Beto · about the quote “Me alegra mi equipo.” (Entrevista A, paragraph 2)'))
    const word = await parts(await docx(quotesByCodeDoc(p, [miedo.id, alegria.id], quotes)))
    expect(word['word/document.xml']).toContain('by Ana, coded by Beto')

    // With a single person in the project, the Word file stays as before (without "by …").
    const solo = applyOps(p, cmdRemoveUser(p, beto, ana)!.do)
    const soloText = quotesByCodeDoc(solo, [miedo.id, alegria.id], filterQuotes(solo, {})).map((b) => ('text' in b ? b.text : ''))
    expect(soloText.some((t) => t.includes('by Ana'))).toBe(false)
    expect(soloText).toContain('Entrevista A · paragraph 1')
  })

  it('Excel: author columns if someone is named; with nobody, same as before', async () => {
    const { p, ana, beto } = withCoders()
    const qs = quotesSheet(p, filterQuotes(p, {}))
    expect(qs.rows[0]).toEqual(['Document', 'Location', 'Quote', 'Codes', 'Comment', 'Quote author', 'Coded by'])
    expect(qs.rows.slice(1).map((r) => r.slice(5))).toEqual([
      ['Ana', 'Ana'],
      ['Ana', 'Ana; Beto'],
      ['', 'No author'],
    ])
    await parts(await xlsx([qs]))
    // A single person: the column stays (it is useful for filtering); with nobody named, there are no author columns.
    const solo = applyOps(p, cmdRemoveUser(p, beto, ana)!.do)
    expect(quotesSheet(solo, filterQuotes(solo, {})).rows.slice(1).map((r) => r.slice(5))).toEqual([
      ['Ana', 'Ana'],
      ['Ana', 'Ana'],
      ['', 'No author'],
    ])
    expect(quotesSheet(sample().p, filterQuotes(sample().p, {})).rows[0]).toHaveLength(5)
  })

  it('every report carries the number of the quote shown on screen, and lists them in reading order', () => {
    const s = sample()
    const p = withNumbers(s.p).project
    const quotes = filterQuotes(p, {})
    const refs = quotes.map(quoteRefs(p))
    expect(refs.every((r) => /^1:\d+$/.test(r))).toBe(true)
    expect(new Set(refs).size).toBe(refs.length)
    const sheet = quotesSheet(p, quotes)
    expect(sheet.rows[0][0]).toBe('No.')
    expect(sheet.rows.slice(1).map((r) => r[0])).toEqual(refs)
    const texts = [...quotesByCodeDoc(p, [s.miedo.id], quotes), ...quotesDoc(p, quotes)].map((b) => ('text' in b ? b.text : ''))
    for (const r of refs) expect(texts.some((t) => t.startsWith(`Quote ${r} · `))).toBe(true)
    const starts = quotes.map((q) => (q.anchor.kind === 'text' ? q.anchor.start : 0))
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
  })
})
