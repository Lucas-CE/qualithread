// Minimal Office files (Word .docx and Excel .xlsx) written by hand in OOXML, with no dependencies besides JSZip.
// Just enough for reports: headings, paragraphs, quotes, tables and sheets with a header.

import JSZip from 'jszip'
import { locale, tr } from '../i18n.ts'

/** Removes characters XML does not allow and escapes the special ones. */
export function xmlText(s: string): string {
  return (
    s
      // oxlint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  )
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

async function zip(files: Record<string, string>): Promise<Uint8Array> {
  const z = new JSZip()
  for (const [name, content] of Object.entries(files)) z.file(name, content)
  return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/zip' })
}

// ───────────────────────── Excel ─────────────────────────

export type Cell = string | number | null | undefined

export interface Sheet {
  name: string
  rows: Cell[][]
  /** width of each column, in characters */
  widths?: number[]
}

function colName(i: number): string {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}

/** Sheet name valid for Excel: without []:*?/\, 31 characters at most and without repeats. */
function sheetNames(sheets: Sheet[]): string[] {
  const used = new Set<string>()
  return sheets.map((s, i) => {
    const base = (s.name.replace(/[[\]:*?/\\]/g, ' ').trim() || tr(`Sheet ${i + 1}`, `Hoja ${i + 1}`)).slice(0, 31)
    let name = base
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 31 - String(k).length - 1)} ${k}`
    used.add(name.toLowerCase())
    return name
  })
}

function sheetXml(s: Sheet): string {
  const rows = s.rows
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          const ref = `${colName(ci)}${ri + 1}`
          const style = ri === 0 ? ' s="1"' : ' s="2"'
          if (v === null || v === undefined || v === '') return ''
          if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${ri === 0 ? style : ''}><v>${v}</v></c>`
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlText(String(v))}</t></is></c>`
        })
        .join('')
      return `<row r="${ri + 1}">${cells}</row>`
    })
    .join('')
  const cols = s.widths?.length
    ? `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`
    : ''
  // First row stays in place when scrolling.
  const view =
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
  return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${view}<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData></worksheet>`
}

export async function xlsx(sheets: Sheet[]): Promise<Uint8Array> {
  const names = sheetNames(sheets)
  const files: Record<string, string> = {
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join('')}</Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((n, i) => `<sheet name="${xmlText(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    // Styles: 0 normal, 1 bold header with a background, 2 text that wraps, aligned to the top.
    'xl/styles.xml': `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEDEFF3"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  }
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s)))
  return zip(files)
}

/** CSV with the separator Excel expects in each language (comma in English, semicolon in Spanish) and a BOM so it reads accents correctly. */
export function csv(rows: Cell[][], sep = tr(',', ';')): string {
  const esc = (v: Cell) => {
    if (v === null || v === undefined) return ''
    const s = String(v)
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return '﻿' + rows.map((r) => r.map(esc).join(sep)).join('\r\n') + '\r\n'
}

// ───────────────────────── Word ─────────────────────────

/** A stretch of a paragraph, or the footnote that goes at that point. */
export type Run = { text: string; bold?: boolean; italic?: boolean } | { note: string }

export type Block =
  | { t: 'title'; text: string }
  | { t: 'h1' | 'h2' | 'h3'; text: string }
  | { t: 'p'; text: string; bold?: boolean }
  /** paragraph with bold, italic and footnotes */
  | { t: 'h2' | 'p' | 'quote'; runs: Run[] }
  /** small gray text (source, date, location) */
  | { t: 'meta'; text: string }
  /** quoted text, indented */
  | { t: 'quote'; text: string }
  /** who said the quote above, indented like it */
  | { t: 'source'; text: string }
  | { t: 'table'; rows: string[][] }

function run(text: string, props = ''): string {
  // Line breaks inside the paragraph go as <w:br/>.
  return text
    .split('\n')
    .map((line, i) => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${i ? '<w:br/>' : ''}<w:t xml:space="preserve">${xmlText(line)}</w:t></w:r>`)
    .join('')
}

function para(style: string, text: string, props = ''): string {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${run(text, props)}</w:p>`
}

/** Footnotes are numbered as they appear (Word keeps 0 and 1 for the separators). */
function richPara(style: string, runs: Run[], notes: string[]): string {
  const body = runs
    .map((r) => ('note' in r ? `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="${notes.push(r.note) + 1}"/></w:r>` : run(r.text, `${r.bold ? '<w:b/>' : ''}${r.italic ? '<w:i/>' : ''}`)))
    .join('')
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${body}</w:p>`
}

function footnotesXml(notes: string[]): string {
  const separator = (id: number, type: string) => `<w:footnote w:type="${type}" w:id="${id}"><w:p><w:r><w:${type}/></w:r></w:p></w:footnote>`
  const list = notes.map(
    (n, i) => `<w:footnote w:id="${i + 2}"><w:p><w:pPr><w:pStyle w:val="Meta"/></w:pPr><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r>${run(` ${n}`)}</w:p></w:footnote>`,
  )
  return `${XML}<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${separator(0, 'separator')}${separator(1, 'continuationSeparator')}${list.join('')}</w:footnotes>`
}

const RICH_STYLE = { h2: 'Heading2', p: 'Normal', quote: 'Quote' } as const

/** A quote and the line that says who said it never end up on different pages: the line goes below it in a chapter and above it in a report. */
function staysWithNext(b: Block, next?: Block): boolean {
  return (b.t === 'quote' && next?.t === 'source') || (b.t === 'meta' && next?.t === 'quote')
}

function blockXml(b: Block, notes: string[]): string {
  if ('runs' in b) return richPara(RICH_STYLE[b.t], b.runs, notes)
  switch (b.t) {
    case 'title':
      return para('Title', b.text)
    case 'h1':
      return para('Heading1', b.text)
    case 'h2':
      return para('Heading2', b.text)
    case 'h3':
      return para('Heading3', b.text)
    case 'p':
      return para('Normal', b.text, b.bold ? '<w:b/>' : '')
    case 'meta':
      return para('Meta', b.text)
    case 'quote':
      return para('Quote', b.text)
    case 'source':
      return para('QuoteSource', b.text)
    case 'table': {
      const cols = Math.max(1, ...b.rows.map((r) => r.length))
      const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${Math.floor(9000 / cols)}"/>`).join('')}</w:tblGrid>`
      const rows = b.rows
        .map(
          (r, ri) =>
            `<w:tr>${ri === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${Array.from({ length: cols }, (_, ci) => `<w:tc><w:tcPr><w:tcW w:w="${Math.floor(9000 / cols)}" w:type="dxa"/>${ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEFF3"/>' : ''}</w:tcPr><w:p><w:pPr><w:pStyle w:val="Cell"/></w:pPr>${run(r[ci] ?? '', ri === 0 ? '<w:b/>' : '')}</w:p></w:tc>`).join('')}</w:tr>`,
        )
        .join('')
      const border = (side: string) => `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="C9CED6"/>`
      return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('')}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>${grid}${rows}</w:tbl><w:p/>`
    }
  }
}

const STYLES = `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:eastAsia="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="${locale}"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="160" w:after="60"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="22"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Meta"><w:name w:val="Meta"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr><w:rPr><w:color w:val="6B7280"/><w:sz w:val="18"/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567" w:right="284"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="C9CED6"/></w:pBdr></w:pPr><w:rPr><w:i/></w:rPr></w:style>
<w:style w:type="paragraph" w:styleId="QuoteSource"><w:name w:val="Quote Source"/><w:basedOn w:val="Meta"/><w:pPr><w:spacing w:after="200"/><w:ind w:left="567"/></w:pPr></w:style>
<w:style w:type="paragraph" w:styleId="Cell"><w:name w:val="Cell"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/></w:pPr><w:rPr><w:sz w:val="20"/></w:rPr></w:style>
</w:styles>`

export async function docx(blocks: Block[], title = tr('Report', 'Informe')): Promise<Uint8Array> {
  const notes: string[] = []
  const body = blocks.map((b, i) => (staysWithNext(b, blocks[i + 1]) ? blockXml(b, notes).replace('</w:pPr>', '<w:keepNext/></w:pPr>') : blockXml(b, notes))).join('')
  const overrides = notes.length ? '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/>' : ''
  const rels = notes.length ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes" Target="footnotes.xml"/>' : ''
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>${overrides}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
    'docProps/core.xml': `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlText(title)}</dc:title><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</dcterms:created></cp:coreProperties>`,
    'word/_rels/document.xml.rels': `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${rels}</Relationships>`,
    ...(notes.length ? { 'word/footnotes.xml': footnotesXml(notes) } : {}),
    'word/styles.xml': STYLES,
    'word/document.xml': `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  })
}
