import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../store/ops.ts'
import { cmdAddSources, cmdCreateTextQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { DocumentError, decodePlainText, readDocumentFile } from './documents.ts'
import { exportQdpx, verifyExport } from './export.ts'
import { importRefiQda } from './import.ts'
import type { Archive, Project } from './model.ts'

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'

async function docx(body: string): Promise<Uint8Array> {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`)
  return zip.generateAsync({ type: 'uint8array' })
}

describe('read new interviews', () => {
  it('.docx: paragraphs, split runs, tabs, breaks, tables; ignores tab stops and deleted text', async () => {
    const bytes = await docx(
      [
        // tab stop in the paragraph's properties: it is NOT text
        '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>Entrevistador:</w:t></w:r><w:r><w:tab/><w:t xml:space="preserve">¿Cómo </w:t></w:r><w:r><w:rPr><w:b/></w:rPr><w:t>empezó?</w:t></w:r></w:p>',
        // tracked change: what was deleted does not appear, what was inserted does
        '<w:p><w:r><w:t xml:space="preserve">Fue en </w:t></w:r><w:del><w:r><w:delText>2019</w:delText></w:r></w:del><w:ins><w:r><w:t>2020</w:t></w:r></w:ins><w:r><w:br/><w:t>otra línea</w:t></w:r></w:p>',
        '<w:p/>',
        '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>celda 1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>celda 2</w:t></w:r></w:p></w:tc></w:tr></w:tbl>',
        '<w:p><w:r><w:t>Fin 😀</w:t></w:r></w:p>',
      ].join(''),
    )
    const doc = await readDocumentFile('Entrevista 07 - María.docx', bytes)
    expect(doc.name).toBe('Entrevista 07 - María')
    expect(doc.format).toBe('docx')
    expect(doc.richExt).toBe('docx')
    expect(doc.text).toBe('Entrevistador:\t¿Cómo empezó?\nFue en 2020\notra línea\n\ncelda 1\ncelda 2\nFin 😀')
  })

  it('.odt: paragraphs, headings, repeated spaces and tabs; ignores notes', async () => {
    const zip = new JSZip()
    zip.file('mimetype', 'application/vnd.oasis.opendocument.text')
    zip.file(
      'content.xml',
      `<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"><office:body><office:text><text:h>Entrevista</text:h><text:p>A:<text:tab/>uno<text:s text:c="3"/>dos<text:note><text:note-body><text:p>nota al pie</text:p></text:note-body></text:note></text:p><text:p>tres<text:line-break/>cuatro</text:p></office:text></office:body></office:document-content>`,
    )
    const doc = await readDocumentFile('e.odt', await zip.generateAsync({ type: 'uint8array' }))
    expect(doc.text).toBe('Entrevista\nA:\tuno   dos\ntres\ncuatro')
  })

  it('.txt: UTF-8 with BOM, UTF-16 and Windows-1252 (old Notepad); \\r\\n becomes \\n', async () => {
    const utf8bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('Año\r\nniño')])
    expect((await readDocumentFile('a.txt', utf8bom)).text).toBe('Año\nniño')
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...'Sí'].flatMap((c) => [c.charCodeAt(0), 0])])
    expect((await readDocumentFile('b.txt', utf16)).text).toBe('Sí')
    const cp1252 = new Uint8Array([0x41, 0xf1, 0x6f, 0x20, 0x93, 0x63, 0x69, 0x74, 0x61, 0x94]) // Año “cita”
    expect(decodePlainText(cp1252)).toBe('Año “cita”')
  })

  it('clear messages for what cannot be read', async () => {
    await expect(readDocumentFile('x.doc', new Uint8Array([1]))).rejects.toThrow(/Save As/)
    await expect(readDocumentFile('x.pdf', new Uint8Array([1]))).rejects.toThrow(DocumentError)
    await expect(readDocumentFile('x.docx', new Uint8Array([1, 2, 3]))).rejects.toThrow(/could not be opened/)
    await expect(readDocumentFile('vacío.txt', new TextEncoder().encode('  \n '))).rejects.toThrow(/has no text/)
  })
})

/** In-memory archive with what was imported plus what was added (like ProjectArchive in the browser). */
function memArchive(base: Archive, local: Map<string, Uint8Array>): Archive {
  return {
    has: (e) => local.has(e) || base.has(e),
    read: async (e) => local.get(e) ?? base.read(e),
  }
}

describe('an added interview goes out in the export', () => {
  it('with its text, its quotes and the original .docx', async () => {
    const r = await importRefiQda({ fileName: 'vacio.qdpx', data: new TextEncoder().encode('<Project xmlns="urn:QDA-XML:project:1.0" name="Tesis"/>') })
    let p: Project = r.project
    const bytes = await docx('<w:p><w:r><w:t>Me cambié de colegio en marzo.</w:t></w:r></w:p><w:p><w:r><w:t>Fue difícil.</w:t></w:r></w:p>')
    const doc = await readDocumentFile('Entrevista 1.docx', bytes)
    const s = makeTextSource({}, doc.name, doc.text)
    const entry = `local/${s.id}.docx`
    s.richFile = { declaredPath: 'Entrevista 1.docx', scheme: 'internal', zipEntry: entry, status: 'ok' }
    p = applyOps(p, cmdAddSources([s])!.do)
    const code = makeCode('Cambio de colegio')
    const q = cmdCreateTextQuotation(p, {}, s.id, 0, 'Me cambié de colegio'.length, [code.id], [code])
    p = applyOps(p, q.do)

    const archive = memArchive(r.archive, new Map([[entry, bytes]]))
    const out = await exportQdpx(p, archive)
    expect(out.warnings).toEqual([])
    expect((await verifyExport(p, out.bytes)).ok).toBe(true)
    const back = await importRefiQda({ fileName: out.fileName, data: out.bytes })
    const bs = back.project.sources[s.id]
    expect(bs.name).toBe('Entrevista 1')
    expect(bs.text).toBe('Me cambié de colegio en marzo.\nFue difícil.')
    expect(back.project.selections[q.quotationId].name).toBe('Me cambié de colegio')
    expect(bs.richFile?.status).toBe('ok')
    expect(await back.archive.read(bs.richFile!.zipEntry!)).toEqual(bytes)
  })
})
