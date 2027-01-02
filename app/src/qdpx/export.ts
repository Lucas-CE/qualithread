// Export to REFI-QDA: whole project (.qdpx) and codebook (.qdc).
//
// Rules we follow (from the specification and the XSD in refi-qda/):
// - Order of elements exactly as in the XSD (strict readers demand it).
// - Text of each document in sources/<guid>.txt (UTF-8 without BOM, \n line breaks), with
//   plainTextPath="internal://<guid>.txt". Positions in code points, exclusive end: that is how ATLAS.ti and the
//   standard count, and with \n alone there is no ambiguity between readers.
// - "sources/" folder always in lowercase. richTextPath only if there is an original .docx/.rtf to copy.
// - Ids that are not GUIDs (the importer's synthetic ones) become stable GUIDs.
// - Codings of the whole document go as a direct <Coding> under the document.

import { remapStudyNote } from '../store/study.ts'
import JSZip from 'jszip'
import { countsOf, importRefiQda } from './import.ts'
import { NUMBERS_MARK } from './numbersXml.ts'
import { tr } from '../i18n.ts'
import type { Anchor, Archive, Code, Coding, Note, Project, Selection, Source, VariableValue } from './model.ts'

/** Origin written in every file we export. Import recognizes it (see origin.ts): it must not change with the app's name. */
export const EXPORT_ORIGIN = 'NuestraApp 0.1'
const NS_PROJECT = 'urn:QDA-XML:project:1.0'
const NS_CODEBOOK = 'urn:QDA-XML:codebook:1.0'

export interface ExportResult {
  bytes: Uint8Array
  fileName: string
  /** the generated project.qde (useful to validate against the XSD) */
  xml: string
  warnings: string[]
}

// ───────────────────────── helpers ─────────────────────────

const GUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Stable GUID for an id that is not one (same id → same GUID in every export). */
export function stableGuid(id: string): string {
  if (GUID_RE.test(id)) return id.toLowerCase()
  // Two 64-bit FNV-1a hashes with different seeds → 128 bits.
  const h = (seed: bigint) => {
    let x = seed
    for (let i = 0; i < id.length; i++) {
      x ^= BigInt(id.charCodeAt(i))
      x = (x * 0x100000001b3n) & 0xffffffffffffffffn
    }
    return x.toString(16).padStart(16, '0')
  }
  const hex = h(0xcbf29ce484222325n) + h(0x84222325cbf29ce4n)
  // UUID v4 format (RFC 4122 variant) so any reader accepts it.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

const g = stableGuid

/** Removes characters XML 1.0 does not allow (positions are not affected: the text of the documents goes in separate files). */
function clean(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, '')
}
function escText(s: string): string {
  return clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#13;')
}
function escAttr(s: string): string {
  return clean(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\t/g, '&#9;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
}

type Attrs = Record<string, string | number | boolean | undefined | null>

/** Minimal XML writer with indentation. */
class Xml {
  private out: string[] = []
  private depth = 0
  private pad() {
    return '  '.repeat(this.depth)
  }
  private attrs(a: Attrs): string {
    return Object.entries(a)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => ` ${k}="${escAttr(String(v))}"`)
      .join('')
  }
  empty(tag: string, a: Attrs = {}) {
    this.out.push(`${this.pad()}<${tag}${this.attrs(a)}/>`)
  }
  text(tag: string, value: string | undefined, a: Attrs = {}) {
    if (value === undefined) return
    this.out.push(`${this.pad()}<${tag}${this.attrs(a)}>${escText(value)}</${tag}>`)
  }
  open(tag: string, a: Attrs = {}) {
    this.out.push(`${this.pad()}<${tag}${this.attrs(a)}>`)
    this.depth++
  }
  close(tag: string) {
    this.depth--
    this.out.push(`${this.pad()}</${tag}>`)
  }
  /** Element with children; if `body` writes nothing, it is left empty (<X/>). */
  node(tag: string, a: Attrs, body: () => void) {
    const start = this.out.length
    this.open(tag, a)
    body()
    if (this.out.length === start + 1) {
      this.out.pop()
      this.depth--
      this.empty(tag, a)
    } else this.close(tag)
  }
  toString() {
    return `<?xml version="1.0" encoding="utf-8"?>\n${this.out.join('\n')}\n`
  }
}

const dateTime = (s: string | undefined) => (s && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.test(s) ? s : undefined)

/**
 * Prepares a text for export: line breaks to \n and a function that converts UTF-16 indices of the original text to
 * code points of the exported text.
 */
export function exportableText(text: string): { text: string; pos: (utf16: number) => number } {
  const map = new Int32Array(text.length + 1)
  let out = ''
  let cp = 0
  for (let i = 0; i < text.length; ) {
    map[i] = cp
    const c = text.charCodeAt(i)
    if (c === 13) {
      // \r\n or a lone \r → \n
      if (text.charCodeAt(i + 1) === 10) {
        map[i + 1] = cp
        i += 2
      } else i += 1
      out += '\n'
      cp++
      continue
    }
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
      const d = text.charCodeAt(i + 1)
      if (d >= 0xdc00 && d <= 0xdfff) {
        map[i + 1] = cp
        out += text[i] + text[i + 1]
        i += 2
        cp++
        continue
      }
    }
    out += text[i]
    i++
    cp++
  }
  map[text.length] = cp
  return { text: out, pos: (u) => map[Math.max(0, Math.min(u, text.length))] }
}

function baseName(path: string): string {
  return path.split('/').pop() ?? path
}

// ───────────────────────── project ─────────────────────────

export async function exportQdpx(p: Project, archive: Archive): Promise<ExportResult> {
  const warnings: string[] = []
  const zip = new JSZip()
  const files = new Set<string>()
  const addFile = (name: string, data: Uint8Array | string) => {
    let n = name
    for (let k = 2; files.has(n.toLowerCase()); k++) n = name.replace(/(\.[^.]*)?$/, (ext) => `-${k}${ext ?? ''}`)
    files.add(n.toLowerCase())
    zip.file(`sources/${n}`, data)
    return n
  }

  // Memos linked to each object (the source of truth is note.targetIds; it includes codings).
  const notesOf = new Map<string, string[]>()
  for (const n of Object.values(p.notes)) {
    for (const t of n.targetIds) notesOf.set(t, [...(notesOf.get(t) ?? []), n.id])
  }
  const users = new Set(Object.keys(p.users).filter((id) => GUID_RE.test(id)))
  const user = (id: string | undefined) => (id && users.has(id) ? id : undefined)
  const meta = (o: { createdBy?: string; created?: string }) => ({ creatingUser: user(o.createdBy), creationDateTime: dateTime(o.created) })

  const x = new Xml()
  x.open('Project', {
    xmlns: NS_PROJECT,
    name: p.name || tr('Project', 'Proyecto'),
    origin: EXPORT_ORIGIN,
    creationDateTime: dateTime(p.created),
    modifiedDateTime: new Date().toISOString(),
    basePath: p.basePath,
  })

  const noteRefs = (ownerId: string) => {
    for (const nid of notesOf.get(ownerId) ?? []) if (p.notes[nid]) x.empty('NoteRef', { targetGUID: g(nid) })
  }
  const coding = (c: Coding) =>
    x.node('Coding', { guid: g(c.id), ...meta(c) }, () => {
      x.empty('CodeRef', { targetGUID: g(c.codeId) })
      noteRefs(c.id)
    })
  const codingsOf = (s: Selection) =>
    s.codingIds
      .map((id) => p.codings[id])
      .filter((c): c is Coding => !!c && !!p.codes[c.codeId])
      .forEach(coding)

  // Users
  if (users.size) {
    x.open('Users')
    for (const id of users) x.empty('User', { guid: id, name: p.users[id].name })
    x.close('Users')
  }

  // CodeBook
  if (p.rootCodeIds.length) {
    x.open('CodeBook')
    x.open('Codes')
    const walk = (id: string) => {
      const c = p.codes[id]
      if (!c) return
      x.node('Code', { guid: g(c.id), name: c.name || tr('Unnamed', 'Sin nombre'), isCodable: c.isCodable, color: c.color }, () => {
        x.text('Description', c.description)
        noteRefs(c.id)
        c.childIds.forEach(walk)
      })
    }
    p.rootCodeIds.forEach(walk)
    x.close('Codes')
    x.close('CodeBook')
  }

  // Variables
  const vars = Object.values(p.variables)
  if (vars.length) {
    x.open('Variables')
    for (const v of vars) x.node('Variable', { guid: g(v.id), name: v.name, typeOfVariable: v.type }, () => x.text('Description', v.description))
    x.close('Variables')
  }
  const variableValue = (vv: VariableValue) => {
    const v = p.variables[vv.variableId]
    if (!v) return
    x.node('VariableValue', {}, () => {
      x.empty('VariableRef', { targetGUID: g(v.id) })
      const val = vv.value
      if (val === null || val === '') return
      switch (v.type) {
        case 'Boolean':
          x.text('BooleanValue', String(val === true || String(val).toLowerCase() === 'true' || val === 1))
          break
        case 'Integer':
          if (Number.isInteger(Number(val))) x.text('IntegerValue', String(Number(val)))
          else
            warnings.push(
              tr(
                `The variable "${v.name}" is a whole number but has the value "${val}": it is exported empty.`,
                `La variable "${v.name}" es entera pero tiene el valor "${val}": se exporta vacía.`,
              ),
            )
          break
        case 'Float':
          if (Number.isFinite(Number(val))) x.text('FloatValue', String(Number(val)))
          else
            warnings.push(
              tr(
                `The variable "${v.name}" is a number but has the value "${val}": it is exported empty.`,
                `La variable "${v.name}" es numérica pero tiene el valor "${val}": se exporta vacía.`,
              ),
            )
          break
        case 'Date':
          x.text('DateValue', String(val).slice(0, 10))
          break
        case 'DateTime':
          x.text('DateTimeValue', String(val))
          break
        default:
          x.text('TextValue', String(val))
      }
    })
  }

  // Cases
  const cases = Object.values(p.cases)
  if (cases.length) {
    x.open('Cases')
    for (const c of cases) {
      x.node('Case', { guid: g(c.id), name: c.name }, () => {
        x.text('Description', c.description)
        c.codeIds.filter((id) => p.codes[id]).forEach((id) => x.empty('CodeRef', { targetGUID: g(id) }))
        c.variableValues.forEach(variableValue)
        c.sourceIds.filter((id) => p.sources[id]).forEach((id) => x.empty('SourceRef', { targetGUID: g(id) }))
        c.selectionIds.filter((id) => p.selections[id]).forEach((id) => x.empty('SelectionRef', { targetGUID: g(id) }))
      })
    }
    x.close('Cases')
  }

  // Sources
  if (p.sourceOrder.length) {
    x.open('Sources')
    for (const sid of p.sourceOrder) {
      const s = p.sources[sid]
      if (s) await writeSource(s)
    }
    x.close('Sources')
  }

  async function copyFile(s: Source, ref: Source['mediaFile'], what: string): Promise<string | undefined> {
    if (!ref) return undefined
    if (ref.zipEntry && ref.status === 'ok' && archive.has(ref.zipEntry)) {
      const name = addFile(baseName(ref.zipEntry), await archive.read(ref.zipEntry))
      return `internal://${name}`
    }
    if (ref.scheme === 'relative' || ref.scheme === 'absolute') {
      warnings.push(
        tr(
          `The ${what} of "${s.name}" did not come inside the original file: the same external path is exported (${ref.declaredPath}).`,
          `El ${what} de "${s.name}" no venía dentro del archivo original: se exporta la misma ruta externa (${ref.declaredPath}).`,
        ),
      )
      return ref.declaredPath
    }
    warnings.push(
      tr(
        `The ${what} of "${s.name}" is not available: the document is exported without it.`,
        `El ${what} de "${s.name}" no está disponible: el documento se exporta sin él.`,
      ),
    )
    return undefined
  }

  /** Writes the text in sources/ and returns the path and the position converter. */
  function writeText(id: string, text: string) {
    const t = exportableText(text)
    const name = addFile(`${g(id)}.txt`, t.text)
    return { path: `internal://${name}`, pos: t.pos }
  }

  function textSelections(s: Source, sels: Selection[], pos: ((u: number) => number) | undefined) {
    for (const q of sels) {
      const a = q.anchor as Extract<Anchor, { kind: 'text' }>
      let start: number
      let end: number
      if (pos) {
        start = pos(a.start)
        end = pos(a.end)
      } else {
        // No text (it did not come in the original): the positions are returned just as they arrived.
        start = q.raw?.start ?? a.start
        end = q.raw?.end ?? a.end
      }
      let name = q.name
      if (!name && s.text !== undefined) name = quoteName(s.text.slice(a.start, a.end))
      x.node('PlainTextSelection', { guid: g(q.id), name, startPosition: start, endPosition: end, ...meta(q) }, () => {
        x.text('Description', q.description)
        codingsOf(q)
        noteRefs(q.id)
      })
    }
  }

  async function writeSource(s: Source) {
    const sels = s.selectionIds.map((id) => p.selections[id]).filter((q): q is Selection => !!q)
    const byKind = (k: Anchor['kind']) => sels.filter((q) => q.anchor.kind === k)
    const whole = byKind('whole')
    const tail = () => {
      whole.forEach(codingsOf)
      noteRefs(s.id)
      whole.forEach((w) => noteRefs(w.id))
      s.variableValues.forEach(variableValue)
    }
    const common = { guid: g(s.id), name: s.name, ...meta(s) }

    if (s.kind === 'text') {
      let pos: ((u: number) => number) | undefined
      let plainTextPath: string | undefined
      if (s.text !== undefined) ({ path: plainTextPath, pos } = writeText(s.id, s.text))
      else
        warnings.push(
          tr(
            `"${s.name}" had no text in the original file: it is exported without text (its quotes keep the original positions).`,
            `"${s.name}" no tenía texto en el archivo original: se exporta sin texto (sus citas quedan con las posiciones originales).`,
          ),
        )
      const rich = isRich(s.richFile?.zipEntry) ? await copyFile(s, s.richFile, tr('original document (formatted)', 'documento original (formato)')) : undefined
      x.node('TextSource', { ...common, richTextPath: rich, plainTextPath }, () => {
        x.text('Description', s.description)
        textSelections(s, byKind('text'), pos)
        tail()
      })
      return
    }

    const path = await copyFile(s, s.mediaFile, tr('file', 'archivo'))

    if (s.kind === 'pdf') {
      x.node('PDFSource', { ...common, path }, () => {
        x.text('Description', s.description)
        for (const q of byKind('pdf')) {
          const a = q.anchor as Extract<Anchor, { kind: 'pdf' }>
          x.node(
            'PDFSelection',
            { guid: g(q.id), name: q.name, page: a.page, firstX: Math.round(a.x1), firstY: Math.round(a.y1), secondX: Math.round(a.x2), secondY: Math.round(a.y2), ...meta(q) },
            () => {
              x.text('Description', q.description)
              codingsOf(q)
              noteRefs(q.id)
            },
          )
        }
        if (s.text !== undefined) {
          const t = writeText(`${s.id}#representacion`, s.text)
          x.node('Representation', { guid: g(`${s.id}#representacion`), name: s.name, plainTextPath: t.path }, () => textSelections(s, byKind('text'), t.pos))
        }
        tail()
      })
      return
    }

    if (s.kind === 'picture') {
      x.node('PictureSource', { ...common, path }, () => {
        x.text('Description', s.description)
        for (const q of byKind('picture')) {
          const a = q.anchor as Extract<Anchor, { kind: 'picture' }>
          x.node(
            'PictureSelection',
            { guid: g(q.id), name: q.name, firstX: Math.round(a.x1), firstY: Math.round(a.y1), secondX: Math.round(a.x2), secondY: Math.round(a.y2), ...meta(q) },
            () => {
              x.text('Description', q.description)
              codingsOf(q)
              noteRefs(q.id)
            },
          )
        }
        tail()
      })
      return
    }

    // audio / video
    const tag = s.kind === 'audio' ? 'AudioSource' : 'VideoSource'
    x.node(tag, { ...common, path }, () => {
      x.text('Description', s.description)
      for (const t of s.transcripts) {
        const tsels = byKind('transcript').filter((q) => (q.anchor as { transcriptId: string }).transcriptId === t.id)
        const written = t.text !== undefined ? writeText(t.id, t.text) : undefined
        const pos = written?.pos ?? ((u: number) => u)
        // Transcript quotes go from one sync point to another.
        const points = [...t.syncPoints]
        const pointAt = (position: number, timeMs: number | undefined) => {
          let sp = points.find((p2) => p2.position === position && (timeMs === undefined || p2.timeMs === timeMs))
          if (!sp) {
            sp = { id: `${t.id}#sp${points.length}`, position, timeMs: timeMs ?? 0 }
            points.push(sp)
          }
          return sp
        }
        const ranges = tsels.map((q) => {
          const a = q.anchor as Extract<Anchor, { kind: 'transcript' }>
          return { q, from: pointAt(a.start, a.beginMs), to: pointAt(a.end, a.endMs) }
        })
        x.node('Transcript', { guid: g(t.id), name: t.name, plainTextPath: written?.path }, () => {
          for (const sp of points) x.empty('SyncPoint', { guid: g(sp.id), timeStamp: Math.round(sp.timeMs), position: pos(sp.position) })
          for (const { q, from, to } of ranges) {
            x.node('TranscriptSelection', { guid: g(q.id), name: q.name, fromSyncPoint: g(from.id), toSyncPoint: g(to.id), ...meta(q) }, () => {
              x.text('Description', q.description)
              codingsOf(q)
              noteRefs(q.id)
            })
          }
          noteRefs(t.id)
        })
      }
      for (const q of byKind('av')) {
        const a = q.anchor as Extract<Anchor, { kind: 'av' }>
        x.node(s.kind === 'audio' ? 'AudioSelection' : 'VideoSelection', { guid: g(q.id), name: q.name, begin: Math.round(a.beginMs), end: Math.round(a.endMs), ...meta(q) }, () => {
          x.text('Description', q.description)
          codingsOf(q)
          noteRefs(q.id)
        })
      }
      tail()
    })
  }

  // Notes
  const notes = Object.values(p.notes)
  if (notes.length) {
    x.open('Notes')
    for (const n of notes) writeNote(n)
    x.close('Notes')
  }
  function writeNote(note: Note) {
    // The ids inside the findings change together with the ones outside.
    const n = remapStudyNote(note, g)
    x.node('Note', { guid: g(n.id), name: n.name || 'Memo', ...meta(n) }, () => {
      x.text('Description', n.description)
      x.text('PlainTextContent', n.text.replace(/\r\n?/g, '\n'))
      noteRefs(n.id)
    })
  }

  // Links
  const links = Object.values(p.links).filter((l) => l.originId && l.targetId)
  if (links.length) {
    x.open('Links')
    for (const l of links) {
      x.node('Link', { guid: g(l.id), name: l.name, direction: l.direction, color: l.color, originGUID: g(l.originId), targetGUID: g(l.targetId) }, () => noteRefs(l.id))
    }
    x.close('Links')
  }

  // Sets
  const sets = Object.values(p.sets)
  if (sets.length) {
    x.open('Sets')
    for (const s of sets) {
      x.node('Set', { guid: g(s.id), name: s.name }, () => {
        x.text('Description', s.description)
        s.codeIds.filter((id) => p.codes[id]).forEach((id) => x.empty('MemberCode', { targetGUID: g(id) }))
        s.sourceIds.filter((id) => p.sources[id]).forEach((id) => x.empty('MemberSource', { targetGUID: g(id) }))
        s.noteIds.filter((id) => p.notes[id]).forEach((id) => x.empty('MemberNote', { targetGUID: g(id) }))
      })
    }
    x.close('Sets')
  }

  // Graphs
  const graphs = Object.values(p.graphs)
  if (graphs.length) {
    x.open('Graphs')
    for (const gr of graphs) {
      const vertexIds = new Set(gr.vertices.map((v) => v.id))
      x.node('Graph', { guid: g(gr.id), name: gr.name }, () => {
        for (const v of gr.vertices) {
          x.empty('Vertex', {
            guid: g(v.id),
            representedGUID: v.representedId ? g(v.representedId) : undefined,
            name: v.name,
            firstX: Math.round(v.x1),
            firstY: Math.round(v.y1),
            secondX: v.x2 !== undefined ? Math.round(v.x2) : undefined,
            secondY: v.y2 !== undefined ? Math.round(v.y2) : undefined,
            shape: SHAPES.has(v.shape ?? '') ? v.shape : undefined,
            color: v.color,
          })
        }
        for (const e of gr.edges.filter((e2) => vertexIds.has(e2.fromVertexId) && vertexIds.has(e2.toVertexId))) {
          x.empty('Edge', {
            guid: g(e.id),
            representedGUID: e.representedId ? g(e.representedId) : undefined,
            name: e.name,
            sourceVertex: g(e.fromVertexId),
            targetVertex: g(e.toVertexId),
            color: e.color,
            direction: DIRECTIONS.has(e.direction ?? '') ? e.direction : undefined,
            lineStyle: LINES.has(e.lineStyle ?? '') ? e.lineStyle : undefined,
          })
        }
      })
    }
    x.close('Graphs')
  }

  x.text('Description', p.description)
  for (const nid of p.projectNoteIds) if (p.notes[nid]) x.empty('NoteRef', { targetGUID: g(nid) })
  x.close('Project')

  const xml = x.toString() + numbersComment(p)
  zip.file('project.qde', xml)
  if (!files.size) zip.folder('sources')
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } })
  return { bytes, fileName: `${safeFileName(p.name || tr('project', 'proyecto'))}.qdpx`, xml, warnings }
}

/**
 * The fixed numbers of documents and quotes, which the standard has no place for: they go in an XML comment at the
 * end, which the other programs skip. The whole-document quote has no id of its own in the standard: it goes with the
 * one import gives it.
 */
function numbersComment(p: Project): string {
  if (!p.numbers) return ''
  const doc = (id: string) => (id ? g(id) : id)
  const rows = Object.entries(p.numbers).map(([id, { scope, n }]) => [p.selections[id]?.anchor.kind === 'whole' || id.endsWith('#documento') ? `${doc(scope)}#documento` : g(id), doc(scope), n])
  return `\n<!--${NUMBERS_MARK}${JSON.stringify(rows)}-->\n`
}

const SHAPES = new Set(['Person', 'Oval', 'Rectangle', 'RoundedRectangle', 'Star', 'LeftTriangle', 'RightTriangle', 'UpTriangle', 'DownTriangle', 'Note'])
const DIRECTIONS = new Set(['Associative', 'OneWay', 'Bidirectional'])
const LINES = new Set(['dotted', 'dashed', 'solid'])

function isRich(entry: string | undefined): boolean {
  return !!entry && /\.(docx|rtf|odt|html?)$/i.test(entry)
}

function quoteName(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > 100 ? `${t.slice(0, 100)}…` : t
}

export function safeFileName(name: string): string {
  return (
    name
      .normalize('NFC')
      // eslint-disable-next-line no-control-regex -- control characters that are not valid in file names
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80) || tr('project', 'proyecto')
  )
}

// ───────────────────────── codebook ─────────────────────────

export function exportQdc(p: Project): { xml: string; fileName: string } {
  const x = new Xml()
  x.open('CodeBook', { xmlns: NS_CODEBOOK, origin: EXPORT_ORIGIN })
  x.open('Codes')
  const walk = (c: Code | undefined) => {
    if (!c) return
    x.node('Code', { guid: g(c.id), name: c.name || tr('Unnamed', 'Sin nombre'), isCodable: c.isCodable, color: c.color }, () => {
      x.text('Description', c.description)
      c.childIds.forEach((id) => walk(p.codes[id]))
    })
  }
  p.rootCodeIds.forEach((id) => walk(p.codes[id]))
  x.close('Codes')
  const codeSets = Object.values(p.sets).filter((s) => s.codeIds.some((id) => p.codes[id]))
  if (codeSets.length) {
    x.open('Sets')
    for (const s of codeSets) {
      x.node('Set', { guid: g(s.id), name: s.name }, () => {
        x.text('Description', s.description)
        s.codeIds.filter((id) => p.codes[id]).forEach((id) => x.empty('MemberCode', { guid: g(id) }))
      })
    }
    x.close('Sets')
  }
  x.close('CodeBook')
  const name = safeFileName(p.name || tr('project', 'proyecto'))
  return { xml: x.toString(), fileName: tr(`${name} - codebook.qdc`, `${name} - libro de códigos.qdc`) }
}

// ───────────────────────── verification ─────────────────────────

/** English names of the counts (their keys are Spanish because they are stored in the import report). */
const COUNT_LABEL: Record<keyof ReturnType<typeof countsOf>, string> = {
  usuarios: 'users',
  documentos: 'documents',
  citas: 'quotes',
  codigos: 'codes',
  codificaciones: 'codings',
  memos: 'memos',
  grupos: 'groups',
  vinculos: 'links',
  variables: 'variables',
  casos: 'cases',
  redes: 'networks',
}

export interface ExportCheck {
  ok: boolean
  counts: ReturnType<typeof countsOf>
  /** text quotes compared with the original */
  textQuotes: number
  /** region quotes (PDF, image) and audio or video quotes compared by their coordinates */
  regionQuotes: number
  problems: string[]
}

/**
 * Reads the exported file again, as another program would, and compares it with the project: same counts, every text
 * quote with exactly the same text and every region or audio/video segment with the same coordinates (whole numbers,
 * as the XSD asks).
 */
export async function verifyExport(p: Project, bytes: Uint8Array): Promise<ExportCheck> {
  const problems: string[] = []
  const back = (await importRefiQda({ fileName: 'verification.qdpx', data: bytes })).project
  const want = countsOf(p)
  const got = countsOf(back)
  for (const k of Object.keys(want) as (keyof typeof want)[]) {
    if (want[k] === got[k]) continue
    problems.push(
      tr(
        `${COUNT_LABEL[k]}: the project has ${want[k]} and the exported file has ${got[k]}.`,
        `${k}: el proyecto tiene ${want[k]} y el archivo exportado ${got[k]}.`,
      ),
    )
  }
  let textQuotes = 0
  for (const q of Object.values(p.selections)) {
    if (q.anchor.kind !== 'text') continue
    const src = p.sources[q.sourceId]
    if (src?.text === undefined) continue
    textQuotes++
    const bq = back.selections[g(q.id)]
    const bt = bq?.anchor.kind === 'text' ? back.sources[bq.sourceId]?.text?.slice(bq.anchor.start, bq.anchor.end) : undefined
    const expected = exportableText(src.text.slice(q.anchor.start, q.anchor.end)).text
    if (bt !== expected) {
      const shown = quoteName(expected).slice(0, 60)
      problems.push(tr(`The quote “${shown}” did not end up in the same place.`, `La cita «${shown}» no quedó en el mismo lugar.`))
    }
  }
  const KIND_LABEL: Record<string, string> = {
    pdf: tr('PDF region', 'región de PDF'),
    picture: tr('image region', 'región de imagen'),
    av: tr('audio or video', 'audio o video'),
  }
  const coords = (a: Anchor) =>
    JSON.stringify(Object.entries(a).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v) : v]))
  let regionQuotes = 0
  for (const q of Object.values(p.selections)) {
    if (q.anchor.kind !== 'pdf' && q.anchor.kind !== 'picture' && q.anchor.kind !== 'av') continue
    regionQuotes++
    const bq = back.selections[g(q.id)]
    if (!bq || coords(bq.anchor) !== coords(q.anchor)) {
      const shown = (q.name || tr('unnamed', 'sin nombre')).slice(0, 60)
      const kind = KIND_LABEL[q.anchor.kind]
      problems.push(tr(`The quote “${shown}” (${kind}) did not end up in the same place.`, `La cita «${shown}» (${kind}) no quedó en el mismo lugar.`))
    }
  }
  return { ok: problems.length === 0, counts: got, textQuotes, regionQuotes, problems }
}
