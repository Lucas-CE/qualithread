// Usage: node scripts/make-regions-fixture.ts
// Generates test-fixtures/regiones.qdpx: a REFI-QDA project with our own 3-page PDF and region quotes (PDFSelection)
// placed on known words and figures, plus a PNG image with one region quote (PictureSelection). It is used to measure
// that regions are drawn where they belong, even on a rotated page (/Rotate 90) and on one whose MediaBox is shifted
// from the origin, and to try drawing new regions.
//
// Coordinates follow REFI-QDA 1.5 § 10.3: PDF points from the bottom left of the MediaBox, page from 0.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import JSZip from 'jszip'
import { charWeight } from '../src/ui/document/pdfRegions.ts'

type Line = { x: number; y: number; size: number; bold?: boolean; text: string }
type Box = { x: number; y: number; w: number; h: number; label: string }
type Page = { mediaBox: [number, number, number, number]; rotate?: number; lines: Line[]; boxes: Box[] }

// Positions in PDF user space (on page 3 they include the shift of the MediaBox).
const PAGES: Page[] = [
  {
    mediaBox: [0, 0, 595, 842],
    lines: [
      { x: 72, y: 770, size: 18, bold: true, text: 'Notas de campo: consejo escolar' },
      { x: 72, y: 730, size: 12, text: 'La directora abrió la sesión pidiendo puntualidad.' },
      { x: 72, y: 712, size: 12, text: 'Los apoderados reclamaron por la falta de recursos.' },
      { x: 72, y: 694, size: 12, text: 'Una profesora dijo que la carga laboral no terminaba nunca.' },
      { x: 72, y: 676, size: 12, text: 'Se acordó revisar el horario de reuniones.' },
    ],
    boxes: [{ x: 360, y: 120, w: 160, h: 100, label: 'Figura 1' }],
  },
  {
    mediaBox: [0, 0, 595, 842],
    rotate: 90,
    lines: [
      { x: 72, y: 770, size: 16, bold: true, text: 'Anexo: asistencia (página girada)' },
      { x: 72, y: 740, size: 12, text: 'Asistieron doce apoderados y cuatro docentes.' },
    ],
    boxes: [{ x: 300, y: 300, w: 200, h: 120, label: 'Tabla 2' }],
  },
  {
    mediaBox: [100, 100, 712, 892],
    lines: [
      { x: 172, y: 800, size: 16, bold: true, text: 'Acuerdos (MediaBox corrido)' },
      { x: 172, y: 770, size: 12, text: 'Próxima reunión: primer martes de abril.' },
    ],
    boxes: [{ x: 400, y: 200, w: 150, h: 90, label: 'Firma' }],
  },
]

/** Width of the text in Helvetica (regions only go over lines in regular Helvetica). */
const approxWidth = (text: string, size: number, _bold?: boolean) => [...text].reduce((w, c) => w + charWeight(c), 0) * (size / 1000)

/** Region (relative to the MediaBox) around a word of a line. */
function wordRegion(page: Page, line: Line, word: string) {
  const i = line.text.indexOf(word)
  if (i < 0) throw new Error(`"${word}" is not in "${line.text}"`)
  const [mx, my] = page.mediaBox
  const x = line.x + approxWidth(line.text.slice(0, i), line.size, line.bold)
  return {
    x1: Math.floor(x - mx - 6),
    y1: Math.floor(line.y - my - line.size * 0.35),
    x2: Math.ceil(x - mx + approxWidth(word, line.size, line.bold) + 4),
    y2: Math.ceil(line.y - my + line.size * 1.05),
  }
}
const boxRegion = (page: Page, b: Box) => {
  const [mx, my] = page.mediaBox
  return { x1: b.x - mx - 4, y1: b.y - my - 4, x2: b.x - mx + b.w + 4, y2: b.y - my + b.h + 4 }
}

// ---------- Minimal PDF written by hand ----------

const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`)
/** WinAnsiEncoding: Spanish accents fall in Latin-1. */
const winAnsi = (s: string) => Buffer.from(esc(s), 'latin1').toString('latin1')

function pageStream(p: Page): string {
  const out: string[] = []
  for (const b of p.boxes) {
    out.push(`0.82 0.86 0.9 rg ${b.x} ${b.y} ${b.w} ${b.h} re f`)
    out.push(`0.2 0.3 0.4 RG 1 w ${b.x} ${b.y} ${b.w} ${b.h} re S`)
    out.push(`BT /F1 11 Tf 0.15 0.2 0.3 rg ${b.x + 10} ${b.y + b.h / 2 - 4} Td (${winAnsi(b.label)}) Tj ET`)
  }
  for (const l of p.lines) out.push(`BT /${l.bold ? 'F2' : 'F1'} ${l.size} Tf 0 0 0 rg ${l.x} ${l.y} Td (${winAnsi(l.text)}) Tj ET`)
  return out.join('\n')
}

function buildPdf(pages: Page[]): Buffer {
  const objs: string[] = []
  const add = (s: string) => objs.push(s) // object number = index + 1
  add('<< /Type /Catalog /Pages 2 0 R >>')
  add('') // Pages, filled in below
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
  const kids: number[] = []
  for (const p of pages) {
    const content = pageStream(p)
    add(`<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`)
    const contentRef = objs.length
    add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [${p.mediaBox.join(' ')}]${p.rotate ? ` /Rotate ${p.rotate}` : ''} ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentRef} 0 R >>`,
    )
    kids.push(objs.length)
  }
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
  let pdf = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets: number[] = []
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

// ---------- PNG image (no dependencies) ----------

// Pixels from the top left (REFI-QDA: top left corner → bottom right).
const IMG = { w: 480, h: 320 }
const ORANGE = { x: 40, y: 40, w: 160, h: 100, rgb: [232, 89, 12] }
const BLUE = { x: 260, y: 160, w: 180, h: 120, rgb: [25, 113, 194] }

function crc32(buf: Buffer): number {
  let c = ~0
  for (const b of buf) {
    c ^= b
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1))
  }
  return ~c >>> 0
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
function buildPng(): Buffer {
  const raw = Buffer.alloc((IMG.w * 3 + 1) * IMG.h)
  for (let y = 0; y < IMG.h; y++) {
    raw[y * (IMG.w * 3 + 1)] = 0 // filter: none
    for (let x = 0; x < IMG.w; x++) {
      let rgb = [241, 243, 245]
      for (const r of [ORANGE, BLUE]) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) rgb = r.rgb
      raw.set(rgb, y * (IMG.w * 3 + 1) + 1 + x * 3)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(IMG.w, 0)
  ihdr.writeUInt32BE(IMG.h, 4)
  ihdr[8] = 8 // bits per channel
  ihdr[9] = 2 // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---------- REFI-QDA project ----------

const G = {
  user: 'A1B2C3D4-0000-4000-8000-000000000001',
  pdf: 'B0000000-0000-4000-8000-000000000001',
  rep: 'B0000000-0000-4000-8000-000000000002',
  img: 'B0000000-0000-4000-8000-000000000003',
  codes: {
    tiempo: 'C0000000-0000-4000-8000-000000000001',
    recursos: 'C0000000-0000-4000-8000-000000000002',
    acuerdos: 'C0000000-0000-4000-8000-000000000003',
  },
}
const guid = (n: number) => `D0000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const xmlEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')
const when = '2026-12-20T10:00:00Z'

/** Region quotes: the name is the text they cover, so the test can check that they land on it. */
type RegionSpec = { page: number; name: string; code: keyof typeof G.codes; r: { x1: number; y1: number; x2: number; y2: number } }
const REGIONS: RegionSpec[] = [
  { page: 0, name: 'puntualidad', code: 'tiempo', r: wordRegion(PAGES[0], PAGES[0].lines[1], 'puntualidad') },
  { page: 0, name: 'falta de recursos', code: 'recursos', r: wordRegion(PAGES[0], PAGES[0].lines[2], 'falta de recursos') },
  { page: 0, name: 'la carga laboral no terminaba nunca', code: 'tiempo', r: wordRegion(PAGES[0], PAGES[0].lines[3], 'la carga laboral no terminaba nunca') },
  { page: 0, name: 'Figura 1', code: 'recursos', r: boxRegion(PAGES[0], PAGES[0].boxes[0]) },
  { page: 1, name: 'doce apoderados', code: 'recursos', r: wordRegion(PAGES[1], PAGES[1].lines[1], 'doce apoderados') },
  { page: 1, name: 'Tabla 2', code: 'recursos', r: boxRegion(PAGES[1], PAGES[1].boxes[0]) },
  { page: 2, name: 'primer martes de abril', code: 'acuerdos', r: wordRegion(PAGES[2], PAGES[2].lines[1], 'primer martes de abril') },
  { page: 2, name: 'Firma', code: 'acuerdos', r: boxRegion(PAGES[2], PAGES[2].boxes[0]) },
]

const repText = PAGES.map((p) => p.lines.map((l) => l.text).join('\n')).join('\n\n')
const textQuote = 'Los apoderados reclamaron'
const tqStart = [...repText.slice(0, repText.indexOf(textQuote))].length

const qde = `<?xml version="1.0" encoding="utf-8"?>
<Project xmlns="urn:QDA-XML:project:1.0" name="Prueba de regiones (PDF e imagen)" origin="make-regions-fixture" creationDateTime="${when}">
  <Users>
    <User guid="${G.user}" name="Prueba"/>
  </Users>
  <CodeBook>
    <Codes>
      <Code guid="${G.codes.tiempo}" name="Tiempo" isCodable="true" color="#E8590C"/>
      <Code guid="${G.codes.recursos}" name="Recursos" isCodable="true" color="#1971C2"/>
      <Code guid="${G.codes.acuerdos}" name="Acuerdos" isCodable="true" color="#2F9E44"/>
    </Codes>
  </CodeBook>
  <Sources>
    <PDFSource guid="${G.pdf}" name="Notas de campo (PDF)" path="internal://${G.pdf}.pdf" creatingUser="${G.user}" creationDateTime="${when}">
${REGIONS.map(
  (q, i) => `      <PDFSelection guid="${guid(i + 1)}" name="${xmlEsc(q.name)}" page="${q.page}" firstX="${q.r.x1}" firstY="${q.r.y1}" secondX="${q.r.x2}" secondY="${q.r.y2}" creatingUser="${G.user}" creationDateTime="${when}">
        <Coding guid="${guid(100 + i)}" creatingUser="${G.user}" creationDateTime="${when}"><CodeRef targetGUID="${G.codes[q.code]}"/></Coding>
      </PDFSelection>`,
).join('\n')}
      <Representation guid="${G.rep}" name="Texto de Notas de campo" plainTextPath="internal://${G.rep}.txt">
        <PlainTextSelection guid="${guid(200)}" name="${textQuote}" startPosition="${tqStart}" endPosition="${tqStart + [...textQuote].length}" creatingUser="${G.user}" creationDateTime="${when}">
          <Coding guid="${guid(201)}" creatingUser="${G.user}" creationDateTime="${when}"><CodeRef targetGUID="${G.codes.recursos}"/></Coding>
        </PlainTextSelection>
      </Representation>
    </PDFSource>
    <PictureSource guid="${G.img}" name="Foto de la pizarra" path="internal://${G.img}.png" creatingUser="${G.user}" creationDateTime="${when}">
      <PictureSelection guid="${guid(300)}" name="Recuadro naranjo" firstX="${ORANGE.x - 6}" firstY="${ORANGE.y - 6}" secondX="${ORANGE.x + ORANGE.w + 6}" secondY="${ORANGE.y + ORANGE.h + 6}" creatingUser="${G.user}" creationDateTime="${when}">
        <Coding guid="${guid(301)}" creatingUser="${G.user}" creationDateTime="${when}"><CodeRef targetGUID="${G.codes.tiempo}"/></Coding>
      </PictureSelection>
    </PictureSource>
  </Sources>
</Project>
`

const zip = new JSZip()
zip.file('project.qde', qde)
zip.file(`sources/${G.pdf}.pdf`, buildPdf(PAGES))
zip.file(`sources/${G.rep}.txt`, repText)
zip.file(`sources/${G.img}.png`, buildPng())
const out = join(import.meta.dirname, '../test-fixtures/regiones.qdpx')
writeFileSync(out, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }))
console.log('written', out)
