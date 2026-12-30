// Read new documents (interviews) to add them to a project: .docx, .odt, .txt and .md.
// The plain text is extracted, which is what gets coded; the original .docx/.odt is stored separately to export it
// with the project (richTextPath in REFI-QDA).

import { DOMParser } from '@xmldom/xmldom'
import JSZip from 'jszip'
import { tr } from '../i18n.ts'

export type DocumentFormat = 'docx' | 'odt' | 'txt'

export interface ReadDocument {
  /** suggested name: the file's name without its extension */
  name: string
  text: string
  format: DocumentFormat
  /** extension of the formatted original worth keeping (docx or odt) */
  richExt?: 'docx' | 'odt'
}

export class DocumentError extends Error {}

export const ACCEPTED = '.docx,.odt,.txt,.md,.text'

const MEDIA: Record<string, 'pdf' | 'picture' | 'audio' | 'video'> = {
  pdf: 'pdf',
  png: 'picture',
  jpg: 'picture',
  jpeg: 'picture',
  gif: 'picture',
  webp: 'picture',
  mp3: 'audio',
  m4a: 'audio',
  wav: 'audio',
  ogg: 'audio',
  oga: 'audio',
  opus: 'audio',
  flac: 'audio',
  aac: 'audio',
  mp4: 'video',
  m4v: 'video',
  mov: 'video',
  webm: 'video',
}

/** Everything that can be added as a document: text, PDF, images, audio and video. */
export const ACCEPTED_ALL = `${ACCEPTED},${Object.keys(MEDIA)
  .map((e) => `.${e}`)
  .join(',')}`

/** Is it a whole project (REFI-QDA), and not an interview? */
export const isProjectFile = (fileName: string) => /\.(qdpx|qde|qdc|xml)$/i.test(fileName)
/** Can it be added as a document, judging by its extension? */
export const isDocumentFile = (fileName: string) => ACCEPTED_ALL.split(',').some((ext) => fileName.toLowerCase().endsWith(ext))

/** Document type of a media file (or undefined if it is text or is not recognized). */
export function mediaKind(fileName: string): { kind: 'pdf' | 'picture' | 'audio' | 'video'; ext: string } | undefined {
  const ext = (/\.([^.]+)$/.exec(fileName)?.[1] ?? '').toLowerCase()
  return MEDIA[ext] ? { kind: MEDIA[ext], ext } : undefined
}

/** Reads an interview file. Throws DocumentError with a message for the person if it cannot. */
export async function readDocumentFile(fileName: string, bytes: Uint8Array): Promise<ReadDocument> {
  const ext = (/\.([^.]+)$/.exec(fileName)?.[1] ?? '').toLowerCase()
  const name = fileName.replace(/\.[^.]+$/, '').trim() || fileName
  let text: string
  let format: DocumentFormat
  switch (ext) {
    case 'docx':
      text = await docxText(bytes)
      format = 'docx'
      break
    case 'odt':
      text = await odtText(bytes)
      format = 'odt'
      break
    case 'txt':
    case 'text':
    case 'md':
      text = decodePlainText(bytes)
      format = 'txt'
      break
    case 'doc':
      throw new DocumentError(
        tr(
          'This is an old Word .doc. Open it in Word and use "Save As" → .docx.',
          'Es un .doc antiguo de Word. Ábrelo en Word y usa "Guardar como" → .docx.',
        ),
      )
    case 'rtf':
      throw new DocumentError(
        tr(
          'Rich text (.rtf) cannot be read yet. Open it in Word or LibreOffice and save it as .docx.',
          'Los .rtf todavía no se leen. Ábrelo en Word o LibreOffice y guárdalo como .docx.',
        ),
      )
    case 'pdf':
      throw new DocumentError(
        tr(
          'PDFs cannot be added yet. If it is a transcript, add it as .docx or .txt.',
          'Los PDF todavía no se pueden agregar. Si es una transcripción, súbela como .docx o .txt.',
        ),
      )
    case 'mp3':
    case 'm4a':
    case 'wav':
    case 'mp4':
      throw new DocumentError(
        tr(
          'Audio and video cannot be added yet: add the transcript as .docx or .txt.',
          'El audio y el video todavía no se pueden agregar: sube la transcripción como .docx o .txt.',
        ),
      )
    default:
      throw new DocumentError(
        tr(
          `The format ".${ext || '?'}" is not recognized. You can add .docx, .odt, .txt and .md.`,
          `No reconozco el formato ".${ext || '?'}". Se aceptan .docx, .odt, .txt y .md.`,
        ),
      )
  }
  text = normalizeText(text)
  if (!text.trim()) throw new DocumentError(tr('The file has no text.', 'El archivo no tiene texto.'))
  return { name, text, format, richExt: format === 'txt' ? undefined : format }
}

/** Line breaks to \n and no BOM at the start. Spaces and everything else are left alone: the text is the source. */
export function normalizeText(t: string): string {
  return t.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
}

/**
 * Plain text with encoding detection: UTF-8/UTF-16 BOM, otherwise strict UTF-8 and, if that fails,
 * Windows-1252 (typical of a .txt saved with the old Notepad in Spanish).
 */
export function decodePlainText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

// ── Word and LibreOffice XML ──

interface XNode {
  nodeType: number
  localName?: string
  nodeValue?: string | null
  childNodes: ArrayLike<XNode>
  getAttribute?: (name: string) => string | null
  getAttributeNS?: (ns: string, name: string) => string | null
}

function parseXml(xml: string): XNode {
  const errors: string[] = []
  const doc = new DOMParser({
    onError: (level, msg) => {
      if (level !== 'warning') errors.push(msg)
    },
  }).parseFromString(xml, 'text/xml')
  if (!doc.documentElement || errors.length) throw new DocumentError(tr('The file is damaged: its content could not be read.', 'El archivo está dañado: no se pudo leer su contenido.'))
  return doc.documentElement as unknown as XNode
}

async function openZip(bytes: Uint8Array, what: string): Promise<JSZip> {
  try {
    return await JSZip.loadAsync(bytes)
  } catch {
    throw new DocumentError(tr(`This does not look like a valid ${what} (it could not be opened).`, `No parece un ${what} válido (no se pudo abrir).`))
  }
}

/** Text of a .docx: paragraphs separated by \n, with tabs and line breaks kept. */
export async function docxText(bytes: Uint8Array): Promise<string> {
  const zip = await openZip(bytes, tr('Word file', 'archivo de Word'))
  const file = zip.file('word/document.xml') ?? zip.file(/(^|\/)document\.xml$/i)[0]
  if (!file) throw new DocumentError(tr('This does not look like a Word file (.docx): its content is missing.', 'No parece un archivo de Word (.docx): falta su contenido.'))
  const root = parseXml(await file.async('string'))
  const out: string[] = []
  const walk = (n: XNode) => {
    if (n.nodeType !== 1) return
    const tag = n.localName ?? ''
    // Properties (pPr, rPr, tblPr…): they can bring <w:tab> that are tab stops, not text.
    if (tag.endsWith('Pr') || tag === 'del' || tag === 'instrText' || tag === 'delText') return
    switch (tag) {
      case 't':
        out.push(textContent(n))
        return
      case 'tab':
        out.push('\t')
        return
      case 'br':
      case 'cr':
        out.push('\n')
        return
      case 'noBreakHyphen':
        out.push('-')
        return
    }
    for (let i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i])
    if (tag === 'p') out.push('\n')
  }
  const body = findFirst(root, 'body') ?? root
  walk(body)
  return trimEndNewlines(out.join(''))
}

/** Text of an .odt (LibreOffice). */
export async function odtText(bytes: Uint8Array): Promise<string> {
  const zip = await openZip(bytes, tr('LibreOffice document', 'documento de LibreOffice'))
  const file = zip.file('content.xml')
  if (!file)
    throw new DocumentError(
      tr(
        'This does not look like a LibreOffice document (.odt): its content is missing.',
        'No parece un documento de LibreOffice (.odt): falta su contenido.',
      ),
    )
  const root = parseXml(await file.async('string'))
  const out: string[] = []
  const walk = (n: XNode, inPara: boolean) => {
    if (n.nodeType === 3 || n.nodeType === 4) {
      if (inPara) out.push(n.nodeValue ?? '')
      return
    }
    if (n.nodeType !== 1) return
    const tag = n.localName ?? ''
    if (tag === 'note' || tag === 'annotation' || tag === 'tracked-changes') return
    if (tag === 's') {
      const c = Number(n.getAttribute?.('text:c') ?? 1)
      out.push(' '.repeat(Number.isFinite(c) && c > 0 ? c : 1))
      return
    }
    if (tag === 'tab') return void out.push('\t')
    if (tag === 'line-break') return void out.push('\n')
    const para = tag === 'p' || tag === 'h'
    for (let i = 0; i < n.childNodes.length; i++) walk(n.childNodes[i], inPara || para)
    if (para) out.push('\n')
  }
  walk(findFirst(root, 'text') ?? root, false)
  return trimEndNewlines(out.join(''))
}

function textContent(n: XNode): string {
  let s = ''
  for (let i = 0; i < n.childNodes.length; i++) {
    const c = n.childNodes[i]
    if (c.nodeType === 3 || c.nodeType === 4) s += c.nodeValue ?? ''
    else if (c.nodeType === 1) s += textContent(c)
  }
  return s
}

function findFirst(n: XNode, localName: string): XNode | undefined {
  if (n.nodeType === 1 && n.localName === localName) return n
  for (let i = 0; i < n.childNodes.length; i++) {
    const hit = findFirst(n.childNodes[i], localName)
    if (hit) return hit
  }
  return undefined
}

function trimEndNewlines(s: string): string {
  return s.replace(/\n+$/, '')
}
