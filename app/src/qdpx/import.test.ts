import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { ImportError, importRefiQda } from './import.ts'
import { nameIsText, resolveTextSelections, textMatchesName } from './text.ts'

const FIXTURES = join(__dirname, '../../test-fixtures')
const EXTERNAL = join(__dirname, '../../../fixtures-externos')

async function load(path: string) {
  return importRefiQda({ fileName: path.split('/').pop()!, data: readFileSync(path) })
}

// ───────────── Synthetic QDPX with every known quirk ─────────────

const G = {
  user: 'AAAAAAAA-0000-4000-8000-000000000001',
  catCode: 'CCCCCCCC-0000-4000-8000-000000000001',
  code1: 'CCCCCCCC-0000-4000-8000-000000000002',
  code2: 'CCCCCCCC-0000-4000-8000-000000000003',
  doc: 'DDDDDDDD-0000-4000-8000-000000000001',
  txt: 'EEEEEEEE-0000-4000-8000-000000000001',
  sel1: '11111111-0000-4000-8000-000000000001',
  sel2: '11111111-0000-4000-8000-000000000002',
  sel3: '11111111-0000-4000-8000-000000000003',
  note: '22222222-0000-4000-8000-000000000001',
  set: '33333333-0000-4000-8000-000000000001',
  link: '44444444-0000-4000-8000-000000000001',
  pdf: 'DDDDDDDD-0000-4000-8000-000000000002',
  pdfFile: 'EEEEEEEE-0000-4000-8000-000000000002',
  pdfSel: '11111111-0000-4000-8000-000000000004',
  pic: 'DDDDDDDD-0000-4000-8000-000000000003',
  picSel: '11111111-0000-4000-8000-000000000005',
  audio: 'DDDDDDDD-0000-4000-8000-000000000004',
  tr: '55555555-0000-4000-8000-000000000001',
  sp1: '66666666-0000-4000-8000-000000000001',
  sp2: '66666666-0000-4000-8000-000000000002',
  trSel: '11111111-0000-4000-8000-000000000006',
}

// Text with BOM, \r\n and an emoji before the quotes: positions are in code points
// counting \r\n as 1 (like ATLAS.ti).
const BODY_LF = 'Entrevista 1\n\nP: ¿Cómo es tu semana? 😅\nR: No me alcanza el tiempo para nada.\nR: Igual me gusta enseñar.'
const BODY_FILE = '\uFEFF' + BODY_LF.replace(/\n/g, '\r\n')
const cp = (s: string) => [...s].length
const q1 = 'No me alcanza el tiempo para nada.'
const q2 = 'Igual me gusta enseñar.'
const s1 = cp(BODY_LF.slice(0, BODY_LF.indexOf(q1)))
const s2 = cp(BODY_LF.slice(0, BODY_LF.indexOf(q2)))

function syntheticQde() {
  return `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="Tesis &quot;sintética&quot;" origin="ATLAS.ti 26.1 (Windows)" basePath="C:/Datos/Tesis Media">
  <Users><User guid="{${G.user}}" name="Investigador"/></Users>
  <CodeBook><Codes>
    <Code guid="{${G.catCode}}" name="Carga laboral" isCodable="false" color="#E53">
      <Code guid="${G.code1}" name="Falta de tiempo" isCodable="true" color="#E53935"><Description>Cuando no alcanza</Description><NoteRef targetGUID="${G.note}"/></Code>
    </Code>
    <Code guid="${G.code2}" name="Vocación::Gusto" isCodable="true"/>
  </Codes></CodeBook>
  <Sources>
    <TextSource guid="${G.doc}" name="Entrevista 01" plainTextPath="internal://${G.txt.toLowerCase()}.txt">
      <PlainTextSelection guid="${G.sel1}" name="No me alcanza el tiempo para…" startPosition="${s1}" endPosition="${s1 + cp(q1)}">
        <Coding guid="77777777-0000-4000-8000-000000000001"><CodeRef targetGUID="${G.code1}"/></Coding>
        <NoteRef targetGUID="${G.note}"/>
      </PlainTextSelection>
      <PlainTextSelection guid="${G.sel2}" name="${q2}" startPosition="${s2}" endPosition="${s2 + cp(q2)}">
        <Coding guid="77777777-0000-4000-8000-000000000002"><CodeRef targetGUID="${G.code2}"/></Coding>
        <Coding guid="77777777-0000-4000-8000-000000000003"><CodeRef targetGUID="${G.code1}"/></Coding>
      </PlainTextSelection>
      <PlainTextSelection guid="${G.sel3}" name="Quotation 1:3" startPosition="0" endPosition="12"/>
      <Coding guid="77777777-0000-4000-8000-000000000004"><CodeRef targetGUID="${G.code2}"/></Coding>
    </TextSource>
    <PDFSource guid="${G.pdf}" name="Paper.pdf" path="internal://${G.pdfFile}.pdf">
      <PDFSelection guid="${G.pdfSel}" name="Región" page="0" firstX="10" firstY="700" secondX="200" secondY="650">
        <Coding guid="77777777-0000-4000-8000-000000000005"><CodeRef targetGUID="${G.code1}"/></Coding>
      </PDFSelection>
    </PDFSource>
    <PictureSource guid="${G.pic}" name="Foto.png" path="internal://no-esta.png">
      <PictureSelection guid="${G.picSel}" name="Quotation 3:1" firstX="1" firstY="2" secondX="30" secondY="40"/>
    </PictureSource>
    <AudioSource guid="${G.audio}" name="" path="relative:///audio/entrevista2.m4a">
      <Transcript guid="${G.tr}" name="Entrevista 02 (audio)">
        <PlainTextContent>Hola, ¿grabando?\r\nSí, partamos.</PlainTextContent>
        <SyncPoint guid="${G.sp1}" timeStamp="0" position="0"/>
        <SyncPoint guid="${G.sp2}" timeStamp="4000" position="16"/>
        <TranscriptSelection guid="${G.trSel}" name="Saludo" fromSyncPoint="${G.sp1}" toSyncPoint="${G.sp2}">
          <Coding guid="77777777-0000-4000-8000-000000000006"><CodeRef targetGUID="${G.code2}"/></Coding>
        </TranscriptSelection>
      </Transcript>
    </AudioSource>
  </Sources>
  <Notes>
    <Note guid="${G.note}" name="Memo: tiempo"><PlainTextContent>Aparece en casi todas.\nOjo con el género.</PlainTextContent></Note>
  </Notes>
  <Links><Link guid="${G.link}" name="es causa de" direction="OneWay" originGUID="${G.code1}" targetGUID="${G.code2}"/></Links>
  <Sets><Set guid="${G.set}" name="Género::Mujer"><MemberSource targetGUID="${G.doc}"/></Set></Sets>
  <NoteRef targetGUID="${G.note}"/>
</Project>`
}

async function syntheticQdpx(): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('Tesis sintética.qde', syntheticQde())
  zip.file(`Sources/${G.txt}.txt`, BODY_FILE) // upper case in the folder and in the GUID
  zip.file(`Sources/${G.pdfFile}.pdf`, '%PDF-1.4 falso')
  return zip.generateAsync({ type: 'uint8array' })
}

describe('text: interpretation of positions', () => {
  it('compares names cut short with "…"', () => {
    expect(textMatchesName('No me alcanza el tiempo para nada.', 'No me alcanza el tiempo para…')).toBe(true)
    expect(textMatchesName('Otra cosa', 'No me alcanza…')).toBe(false)
  })

  it('an automatic name is not taken for the text of the quote, in English or Spanish', () => {
    for (const name of ['Quotation 6:1', 'Quote 3', 'Cita 3', 'Segment 1:05', 'Segmento 1:05']) expect(nameIsText(name)).toBe(false)
    for (const name of ['Quote from my mother', 'Cita con el director']) expect(nameIsText(name)).toBe(true)
  })

  it('detects \\r\\n counted as 1 and code points', () => {
    const r = resolveTextSelections(BODY_FILE.replace(/^\uFEFF/, ''), [
      { id: 'a', name: q1, start: s1, end: s1 + cp(q1) },
      { id: 'b', name: q2, start: s2, end: s2 + cp(q2) },
    ])
    expect(r.mode).toEqual({ newline: 'lf', unit: 'codepoint', end: 'exclusive' })
    expect(r.selections.map((s) => r.text.slice(s.start, s.end))).toEqual([q1, q2])
    expect(r.verification.ok).toBe(2)
  })

  it('detects \\r\\n counted as 2 and UTF-16 units (NVivo style)', () => {
    const raw = BODY_LF.replace(/\n/g, '\r\n')
    const start = raw.indexOf(q1)
    const r = resolveTextSelections(raw, [{ id: 'a', name: q1, start, end: start + q1.length }])
    expect(r.mode.newline).toBe('raw')
    expect(r.mode.unit).toBe('utf16')
    expect(r.text.slice(r.selections[0].start, r.selections[0].end)).toBe(q1)
  })

  it('detects an inclusive end', () => {
    const start = BODY_LF.indexOf(q2)
    const r = resolveTextSelections(BODY_LF, [{ id: 'a', name: q2, start: cp(BODY_LF.slice(0, start)), end: cp(BODY_LF.slice(0, start)) + cp(q2) - 1 }])
    expect(r.mode.end).toBe('inclusive')
    expect(r.selections[0].check).toBe('ok')
  })
})

describe('synthetic QDPX with every quirk', () => {
  it('imports everything and verifies it', async () => {
    const { project: p, archive } = await importRefiQda({ fileName: 'sintetico.qdpx', data: await syntheticQdpx() })
    const r = p.report

    expect(p.name).toBe('Tesis "sintética"')
    expect(p.vendor).toBe('atlasti')
    expect(r.qdeEntry).toBe('Tesis sintética.qde')
    expect(r.counts).toMatchObject({ documentos: 4, codigos: 3, memos: 1, grupos: 1, vinculos: 1, usuarios: 1 })
    // 3 text + 1 PDF + 1 image + 1 transcript (the whole-document one does not count as a quote)
    expect(r.counts.citas).toBe(6)

    // GUID with braces and upper case → normalized
    expect(p.users[G.user.toLowerCase()].name).toBe('Investigador')
    // Hierarchy and #RGB color expanded
    const cat = p.codes[G.catCode.toLowerCase()]
    expect(cat.isCodable).toBe(false)
    expect(cat.color).toBe('#ee5533')
    expect(cat.childIds).toEqual([G.code1.toLowerCase()])

    // Text: BOM removed, \r\n normalized, exact quotes
    const doc = p.sources[G.doc.toLowerCase()]
    expect(doc.text).toBe(BODY_LF)
    expect(doc.textFile?.status).toBe('ok')
    const sel1 = p.selections[G.sel1.toLowerCase()]
    if (sel1.anchor.kind !== 'text') throw new Error('anchor')
    expect(doc.text!.slice(sel1.anchor.start, sel1.anchor.end)).toBe(q1)
    expect(sel1.check).toBe('ok')
    expect(p.selections[G.sel3.toLowerCase()].check).toBe('sin-nombre')
    expect(r.verification).toEqual({ checked: 2, ok: 2, mismatched: 0, unverifiable: 1 })

    // Coding of the whole document
    const whole = p.selections[`${G.doc.toLowerCase()}#documento`]
    expect(whole.anchor.kind).toBe('whole')
    expect(whole.codingIds).toHaveLength(1)
    expect(r.counts.codificaciones).toBe(6)

    // Memo linked to code, quote and project
    const note = p.notes[G.note.toLowerCase()]
    expect(note.text).toContain('Ojo con el género')
    expect(note.targetIds.sort()).toEqual([G.code1.toLowerCase(), G.sel1.toLowerCase()].sort())
    expect(p.projectNoteIds).toEqual([G.note.toLowerCase()])
    expect(p.codes[G.code1.toLowerCase()].noteIds).toEqual([G.note.toLowerCase()])

    // PDF included; image missing; external audio with its name taken from the transcript
    const pdf = p.sources[G.pdf.toLowerCase()]
    expect(pdf.mediaFile?.status).toBe('ok')
    expect(archive.has(pdf.mediaFile!.zipEntry!)).toBe(true)
    expect(p.sources[G.pic.toLowerCase()].mediaFile?.status).toBe('faltante')
    const audio = p.sources[G.audio.toLowerCase()]
    expect(audio.mediaFile?.status).toBe('externo')
    expect(audio.name).toBe('Entrevista 02 (audio)')
    const trSel = p.selections[G.trSel.toLowerCase()]
    if (trSel.anchor.kind !== 'transcript') throw new Error('anchor')
    expect(audio.transcripts[0].text!.slice(trSel.anchor.start, trSel.anchor.end)).toBe('Hola, ¿grabando?')
    expect(trSel.anchor.endMs).toBe(4000)

    // Useful warnings
    const msgs = r.warnings.map((w) => w.message).join('\n')
    expect(msgs).toContain('not "project.qde"')
    expect(msgs).toContain('Género')
    expect(msgs).toContain('"::"')
    expect(msgs).toContain('C:/Datos/Tesis Media')
    expect(r.notCarriedByStandard.length).toBeGreaterThan(0)
  })

  it('rejects files that are not QDPX with a clear message', async () => {
    await expect(importRefiQda({ fileName: 'x.qdpx', data: new TextEncoder().encode('hola') })).rejects.toThrow(ImportError)
    const zip = new JSZip()
    zip.file('otra-cosa.txt', 'x')
    await expect(importRefiQda({ fileName: 'x.qdpx', data: await zip.generateAsync({ type: 'uint8array' }) })).rejects.toThrow(/\.qde/)
  })

  it('imports a .qdc codebook', async () => {
    const qdc = `<?xml version="1.0"?><CodeBook xmlns="urn:QDA-XML:codebook:1.0" origin="MAXQDA 24"><Codes>
      <Code guid="${G.code1}" name="A" isCodable="true"><Code guid="${G.code2}" name="B" isCodable="true"/></Code></Codes>
      <Sets><Set guid="${G.set}" name="S"><MemberCode guid="${G.code2}"/></Set></Sets></CodeBook>`
    const { project: p } = await importRefiQda({ fileName: 'libro.qdc', data: new TextEncoder().encode(qdc) })
    expect(p.report.kind).toBe('libro-de-codigos')
    expect(p.report.counts.codigos).toBe(2)
    expect(p.sets[G.set.toLowerCase()].codeIds).toEqual([G.code2.toLowerCase()])
  })
})

describe('our own example (validated against the official XSD)', () => {
  it('imports every entity', async () => {
    const { project: p } = await load(join(FIXTURES, 'ejemplo-spec.qdpx'))
    expect(p.report.counts).toMatchObject({ documentos: 1, citas: 2, codigos: 3, memos: 1, grupos: 1, vinculos: 1, variables: 2, casos: 1, redes: 1 })
    expect(p.report.verification.mismatched).toBe(0)
  })
})

// Real exports downloaded from public repositories (not versioned; see fixtures-externos/).
const atlas = join(EXTERNAL, 'atlas26-mac-imbustai.qdpx')
const nvivo = join(EXTERNAL, 'nvivo12-win-oltas.qdpx')

describe.skipIf(!existsSync(atlas))('real ATLAS.ti 26 export (Mac)', () => {
  it('places the 161 quotes exactly', async () => {
    const { project: p } = await load(atlas)
    expect(p.report.counts).toMatchObject({ documentos: 13, citas: 161, codigos: 33, codificaciones: 245 })
    expect(p.report.verification).toEqual({ checked: 161, ok: 161, mismatched: 0, unverifiable: 0 })
    expect(p.report.warnings.filter((w) => w.level === 'error')).toEqual([])
  })
})

describe.skipIf(!existsSync(nvivo))('real NVivo 12 export (Windows)', () => {
  it('detects \\r\\n as 2 and UTF-16, and leaves the quotes at word boundaries', async () => {
    const { project: p } = await load(nvivo)
    const src = Object.values(p.sources).find((s) => s.selectionIds.length > 0)!
    expect(src.offsetMode).toEqual({ newline: 'raw', unit: 'utf16', end: 'exclusive' })
    expect(p.report.counts).toMatchObject({ documentos: 2, citas: 2759, codigos: 152, codificaciones: 2759 })
    expect(p.report.warnings.filter((w) => w.level === 'error')).toEqual([])
  })
})
