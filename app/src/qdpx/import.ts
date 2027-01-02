// REFI-QDA importer: reads a .qdpx (ZIP with the .qde and sources/), a loose .qde/.xml or a .qdc codebook, and
// converts it to the internal model with an import report.
// Follows the specification in refi-qda/ and tolerates the quirks listed in app/README.md.

import JSZip from 'jszip'
import { numbersIn } from './numbersXml.ts'
import { DOMParser } from '@xmldom/xmldom'
import { tr } from '../i18n.ts'
import type {
  Anchor,
  Archive,
  Case,
  Code,
  Coding,
  FileRef,
  Graph,
  GroupSet,
  ImportReport,
  ImportResult,
  Link,
  Note,
  Project,
  Selection,
  Source,
  SourceKind,
  Transcript,
  Variable,
  VariableValue,
  Vendor,
  Warning,
} from './model.ts'
import { positionToUtf16, resolveTextSelections, type RawTextSelection } from './text.ts'

export class ImportError extends Error {}

const PROJECT_NS = 'urn:QDA-XML:project:1.0'
const CODEBOOK_NS = 'urn:QDA-XML:codebook:1.0'

// ───────────────────────── XML helpers ─────────────────────────

type El = Element

function kids(el: El, name?: string): El[] {
  const out: El[] = []
  const nodes = el.childNodes
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i] as unknown as El
    if (n.nodeType === 1 && (!name || n.localName === name)) out.push(n)
  }
  return out
}

function kid(el: El, name: string): El | undefined {
  return kids(el, name)[0]
}

function attr(el: El, name: string): string | undefined {
  return el.hasAttribute(name) ? el.getAttribute(name) ?? undefined : undefined
}

function textOf(el: El | undefined): string | undefined {
  if (!el) return undefined
  return el.textContent ?? ''
}

function num(v: string | undefined, fallback = 0): number {
  if (v === undefined || v === '') return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

/** Normalized GUID: lowercase, without braces or spaces. */
export function normGuid(g: string | undefined | null): string {
  const id = (g ?? '').trim().replace(/^\{|\}$/g, '').toLowerCase()
  // “constructor” is not a guid, and as a key it would find what every object has.
  return id in {} ? `${id}-` : id
}

function guidOf(el: El): string {
  return normGuid(attr(el, 'guid'))
}

function description(el: El): string | undefined {
  const d = textOf(kid(el, 'Description'))?.trim()
  return d ? d : undefined
}

// ───────────────────────── reading files ─────────────────────────

function decodeText(bytes: Uint8Array): { text: string; bom: boolean } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder('utf-16le').decode(bytes), bom: true }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { text: new TextDecoder('utf-16be').decode(bytes), bom: true }
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf
  // TextDecoder drops the UTF-8 BOM by default: that way it does not shift position 0.
  return { text: new TextDecoder('utf-8').decode(bytes), bom }
}

class ZipArchive implements Archive {
  private byLower = new Map<string, string>()
  private byBase = new Map<string, string[]>()
  private zip: JSZip | null
  constructor(zip: JSZip | null) {
    this.zip = zip
    if (!zip) return
    zip.forEach((path, file) => {
      if (file.dir) return
      this.byLower.set(path.toLowerCase(), path)
      const base = path.split('/').pop()!.toLowerCase()
      this.byBase.set(base, [...(this.byBase.get(base) ?? []), path])
    })
  }
  entries(): string[] {
    return [...this.byLower.values()]
  }
  has(entry: string): boolean {
    return this.byLower.has(entry.toLowerCase())
  }
  /** Looks for an entry ignoring case (sources/ vs Sources/, GUID in upper or lower case). */
  find(name: string, preferDir?: string): string | undefined {
    const clean = name.replace(/^\/+/, '')
    if (preferDir) {
      const hit = this.byLower.get(`${preferDir}/${clean}`.toLowerCase())
      if (hit) return hit
    }
    const direct = this.byLower.get(clean.toLowerCase())
    if (direct) return direct
    const base = clean.split('/').pop()!.toLowerCase()
    const hits = this.byBase.get(base)
    return hits?.[0]
  }
  async read(entry: string): Promise<Uint8Array> {
    const real = this.byLower.get(entry.toLowerCase())
    if (!this.zip || !real) throw new ImportError(tr(`Not in the file: ${entry}`, `No está en el archivo: ${entry}`))
    return this.zip.file(real)!.async('uint8array')
  }
}

// ───────────────────────── vendor and fixed notices ─────────────────────────

export function detectVendor(origin: string): Vendor {
  const o = origin.toLowerCase()
  if (o.includes('atlas')) return 'atlasti'
  if (o.includes('nvivo')) return 'nvivo'
  if (o.includes('maxqda')) return 'maxqda'
  if (o.includes('quirkos')) return 'quirkos'
  if (o.includes('qualcoder')) return 'qualcoder'
  return 'otro'
}

const NOT_CARRIED: Record<Vendor, string[]> = {
  atlasti: [
    tr('Smart codes, smart groups and smart memos (saved queries)', 'Smart codes, smart groups y smart memos (consultas guardadas)'),
    tr(
      'Query Tool queries, co-occurrence tables and code-document tables (they are calculations: they are redone)',
      'Consultas del Query Tool, tablas de co-ocurrencia y tablas código-documento (son cálculos: se rehacen)',
    ),
    tr(
      'Formal properties of relations (transitive, symmetric) and some relation types',
      'Propiedades formales de las relaciones (transitiva, simétrica) y algunos tipos de relación',
    ),
    tr('Coding weights', 'Pesos de las codificaciones (weights)'),
    tr('AI summaries and suggestions', 'Resúmenes y sugerencias de IA'),
    tr('Geographic, survey and social media documents', 'Documentos geográficos, encuestas y de redes sociales'),
    tr('In PDFs, text quotes arrive as rectangular regions on each page', 'En PDF, las citas de texto llegan como regiones rectangulares por página'),
  ],
  nvivo: [
    tr('Matrices, maps, queries and dynamic sets', 'Matrices, mapas, consultas y conjuntos dinámicos'),
    tr('Relationship codes and "see also" links', 'Códigos de relación y vínculos "see also"'),
    tr('Source folders and custom order', 'Carpetas de fuentes y orden personalizado'),
    tr('Text coding in PDFs arrives as a memo', 'La codificación de texto en PDF llega como memo'),
  ],
  maxqda: [
    tr('Document sets, tables, summaries and paraphrases', 'Conjuntos de documentos, tablas, resúmenes y paráfrasis'),
    tr('Complex maps, code variables, stop lists and dictionaries', 'Mapas complejos, variables de código, listas de exclusión y diccionarios'),
    tr('Comments cut to 511 characters', 'Comentarios truncados a 511 caracteres'),
  ],
  quirkos: [],
  qualcoder: [],
  otro: [],
}

// ───────────────────────── import ─────────────────────────

export interface ImportInput {
  fileName: string
  data: Uint8Array | ArrayBuffer
}

/** Counts of a project, the same ones the import report shows. The keys are stored in report_json. */
export function countsOf(p: Project): ImportReport['counts'] {
  return {
    usuarios: Object.keys(p.users).length,
    documentos: p.sourceOrder.length,
    citas: Object.values(p.selections).filter((s) => s.anchor.kind !== 'whole').length,
    codigos: Object.keys(p.codes).length,
    codificaciones: Object.keys(p.codings).length,
    memos: Object.keys(p.notes).length,
    grupos: Object.keys(p.sets).length,
    vinculos: Object.keys(p.links).length,
    variables: Object.keys(p.variables).length,
    casos: Object.keys(p.cases).length,
    redes: Object.keys(p.graphs).length,
  }
}

/** Reopens the files (PDF, audio…) of an already imported QDPX, from its stored bytes. */
export async function archiveFromBytes(bytes: Uint8Array | undefined): Promise<Archive> {
  if (!bytes || !(bytes[0] === 0x50 && bytes[1] === 0x4b)) return new ZipArchive(null)
  return new ZipArchive(await JSZip.loadAsync(bytes))
}

export async function importRefiQda(input: ImportInput): Promise<ImportResult> {
  const bytes = input.data instanceof Uint8Array ? input.data : new Uint8Array(input.data)
  const warnings: Warning[] = []

  // ZIP (qdpx) or loose XML (qde/qdc)?
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  let xml: string
  let archive: ZipArchive
  let qdeEntry: string | undefined

  if (isZip) {
    let zip: JSZip
    try {
      zip = await JSZip.loadAsync(bytes)
    } catch {
      throw new ImportError(tr('The file looks like a ZIP, but it is damaged or incomplete.', 'El archivo parece un ZIP, pero está dañado o incompleto.'))
    }
    archive = new ZipArchive(zip)
    const entries = archive.entries()
    const atRoot = entries.filter((e) => !e.includes('/') && /\.(qde|qdc)$/i.test(e))
    const anywhere = entries.filter((e) => /\.(qde|qdc)$/i.test(e))
    qdeEntry =
      atRoot.find((e) => e.toLowerCase() === 'project.qde') ?? atRoot.find((e) => /\.qde$/i.test(e)) ?? atRoot[0] ?? anywhere[0]
    if (!qdeEntry) {
      throw new ImportError(
        tr(
          'The project file (.qde) was not found inside the QDPX. Is it a REFI-QDA export? In ATLAS.ti: Project → Export → REFI-QDA Project.',
          'No encontré el archivo del proyecto (.qde) dentro del QDPX. ¿Es una exportación REFI-QDA? En ATLAS.ti: Proyecto → Exportar → Proyecto REFI-QDA.',
        ),
      )
    }
    if (qdeEntry.toLowerCase() !== 'project.qde') {
      warnings.push({
        level: 'info',
        message: tr(
          `The project is called "${qdeEntry}" and not "project.qde" as the standard says (ATLAS.ti on Mac does this). It was read all the same.`,
          `El proyecto se llama "${qdeEntry}" y no "project.qde" como dice el estándar (lo hace ATLAS.ti en Mac). Se leyó igual.`,
        ),
      })
    }
    xml = decodeText(await archive.read(qdeEntry)).text
  } else {
    archive = new ZipArchive(null)
    const { text } = decodeText(bytes)
    if (!text.trimStart().startsWith('<')) {
      throw new ImportError(
        tr(
          'The format is not recognized. Open a .qdpx file (or a REFI-QDA .qde / .qdc).',
          'No reconozco el formato. Sube un archivo .qdpx (o un .qde / .qdc de REFI-QDA).',
        ),
      )
    }
    xml = text
    warnings.push({
      level: 'aviso',
      message: tr(
        'Only the project XML was loaded, without the sources/ folder: the texts and files of the documents will not be available.',
        'Se cargó solo el XML del proyecto, sin la carpeta sources/: los textos y archivos de los documentos no estarán disponibles.',
      ),
    })
  }

  const parseErrors: string[] = []
  const doc = new DOMParser({
    onError: (level, msg) => {
      if (level !== 'warning') parseErrors.push(msg)
    },
  }).parseFromString(xml, 'text/xml')
  const root = doc.documentElement as unknown as El | null
  if (!root || parseErrors.length) {
    const why = parseErrors[0] ?? tr('empty document', 'documento vacío')
    throw new ImportError(tr(`The project XML could not be read: ${why}`, `El XML del proyecto no se pudo leer: ${why}`))
  }

  if (root.localName === 'CodeBook') {
    return importCodebookOnly(root, input.fileName, archive, warnings)
  }
  if (root.localName !== 'Project') {
    throw new ImportError(
      tr(`The XML is not a REFI-QDA project (root <${root.localName}>).`, `El XML no es un proyecto REFI-QDA (raíz <${root.localName}>).`),
    )
  }
  const ns = root.namespaceURI ?? undefined
  if (ns !== PROJECT_NS) {
    const found = ns ?? tr('none', 'ninguno')
    warnings.push({
      level: 'aviso',
      message: tr(`Unexpected namespace: "${found}". We tried to read it anyway.`, `Namespace inesperado: "${found}". Se intentó leer igual.`),
    })
  }

  const origin = attr(root, 'origin') ?? ''
  const vendor = detectVendor(origin)
  const project: Project = {
    name: attr(root, 'name') ?? input.fileName.replace(/\.[^.]+$/, ''),
    origin,
    vendor,
    description: description(root),
    basePath: attr(root, 'basePath'),
    created: attr(root, 'creationDateTime'),
    modified: attr(root, 'modifiedDateTime'),
    users: {},
    codes: {},
    rootCodeIds: [],
    sources: {},
    sourceOrder: [],
    selections: {},
    codings: {},
    notes: {},
    projectNoteIds: [],
    sets: {},
    links: {},
    variables: {},
    cases: {},
    graphs: {},
    numbers: numbersIn(xml),
    report: undefined as unknown as ImportReport,
  }

  const ctx = new Ctx(project, archive, warnings)

  for (const u of kids(kid(root, 'Users') ?? root, 'User')) {
    const id = guidOf(u)
    project.users[id] = { id, name: attr(u, 'name') ?? attr(u, 'id') ?? tr('Unnamed', 'Sin nombre') }
  }

  const codebook = kid(root, 'CodeBook')
  if (codebook) ctx.readCodes(kid(codebook, 'Codes'))

  for (const v of kids(kid(root, 'Variables') ?? root, 'Variable')) {
    const id = guidOf(v)
    project.variables[id] = {
      id,
      name: attr(v, 'name') ?? 'Variable',
      type: (attr(v, 'typeOfVariable') as Variable['type']) ?? 'Text',
      description: description(v),
    }
  }

  // Notes first: their text may come from a file.
  for (const n of kids(kid(root, 'Notes') ?? root, 'Note')) await ctx.readNote(n)

  const sources = kid(root, 'Sources')
  if (sources) {
    for (const s of kids(sources)) await ctx.readSource(s)
  }

  for (const c of kids(kid(root, 'Cases') ?? root, 'Case')) ctx.readCase(c)
  for (const l of kids(kid(root, 'Links') ?? root, 'Link')) ctx.readLink(l)
  for (const s of kids(kid(root, 'Sets') ?? root, 'Set')) ctx.readSet(s)
  for (const g of kids(kid(root, 'Graphs') ?? root, 'Graph')) ctx.readGraph(g)
  for (const nr of kids(root, 'NoteRef')) ctx.noteRef('__project__', nr)

  ctx.finish()

  project.report = ctx.report(input.fileName, 'proyecto', ns, qdeEntry)
  return { project, archive }
}

class Ctx {
  private project: Project
  private archive: ZipArchive
  private warnings: Warning[]
  private pendingNoteRefs: { ownerId: string; noteId: string }[] = []

  constructor(project: Project, archive: ZipArchive, warnings: Warning[]) {
    this.project = project
    this.archive = archive
    this.warnings = warnings
  }

  warn(level: Warning['level'], message: string, objectId?: string) {
    this.warnings.push({ level, message, objectId })
  }

  noteRef(ownerId: string, el: El) {
    const noteId = normGuid(attr(el, 'targetGUID'))
    if (noteId) this.pendingNoteRefs.push({ ownerId, noteId })
  }

  // ── codes ──
  readCodes(codesEl: El | undefined) {
    if (!codesEl) return
    const walk = (el: El, parentId?: string) => {
      const id = guidOf(el)
      const code: Code = {
        id,
        name: attr(el, 'name') ?? tr('Unnamed', 'Sin nombre'),
        color: normColor(attr(el, 'color')),
        description: description(el),
        isCodable: (attr(el, 'isCodable') ?? 'true').toLowerCase() !== 'false',
        parentId,
        childIds: [],
        noteIds: [],
      }
      if (this.project.codes[id]) this.warn('aviso', tr(`Code with a repeated GUID: "${code.name}".`, `Código con GUID repetido: "${code.name}".`), id)
      this.project.codes[id] = code
      if (parentId) this.project.codes[parentId].childIds.push(id)
      else this.project.rootCodeIds.push(id)
      for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
      for (const child of kids(el, 'Code')) walk(child, id)
    }
    for (const c of kids(codesEl, 'Code')) walk(c)
  }

  // ── file paths ──
  resolveFile(declared: string | undefined): FileRef | undefined {
    if (!declared) return undefined
    const m = /^([a-z]+):\/\/(.*)$/i.exec(declared)
    const scheme = (m?.[1].toLowerCase() ?? 'desconocido') as FileRef['scheme']
    const rest = decodeURIComponent(m?.[2] ?? declared)
    if (scheme === 'internal') {
      const entry = this.archive.find(rest, 'sources')
      return { declaredPath: declared, scheme, zipEntry: entry, status: entry ? 'ok' : 'faltante' }
    }
    // relative:// and absolute:// point outside the ZIP; sometimes the file is inside all the same.
    const base = rest.split('/').pop() ?? rest
    const entry = this.archive.find(base, 'sources')
    return {
      declaredPath: declared,
      scheme: scheme === 'relative' || scheme === 'absolute' ? scheme : 'desconocido',
      zipEntry: entry,
      status: entry ? 'ok' : 'externo',
    }
  }

  async readTextFile(ref: FileRef | undefined): Promise<string | undefined> {
    if (!ref?.zipEntry) return undefined
    const { text } = decodeText(await this.archive.read(ref.zipEntry))
    return text
  }

  /** Text of a TextSource-like element: inline PlainTextContent or plainTextPath. */
  async readPlainText(el: El): Promise<{ text?: string; file?: FileRef }> {
    const inline = kid(el, 'PlainTextContent')
    if (inline) return { text: textOf(inline) ?? '' }
    const file = this.resolveFile(attr(el, 'plainTextPath'))
    return { text: await this.readTextFile(file), file }
  }

  // ── memos ──
  async readNote(el: El) {
    const id = guidOf(el)
    const { text, file } = await this.readPlainText(el)
    const note: Note = {
      id,
      name: attr(el, 'name') ?? 'Memo',
      text: text ?? '',
      description: description(el),
      createdBy: normGuid(attr(el, 'creatingUser')) || undefined,
      created: attr(el, 'creationDateTime'),
      targetIds: [],
    }
    if (file && file.status !== 'ok')
      this.warn(
        'aviso',
        tr(
          `The text of the memo "${note.name}" was not found (${file.declaredPath}).`,
          `No encontré el texto del memo "${note.name}" (${file.declaredPath}).`,
        ),
        id,
      )
    this.project.notes[id] = note
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
    const sels = kids(el, 'PlainTextSelection')
    if (sels.length) {
      this.warn(
        'info',
        tr(
          `The memo "${note.name}" has ${sels.length === 1 ? '1 quote' : `${sels.length} quotes`} inside; quotes in memos are not imported yet.`,
          `El memo "${note.name}" tiene ${sels.length} cita(s) dentro; todavía no se importan las citas en memos.`,
        ),
        id,
      )
    }
  }

  // ── documents ──
  async readSource(el: El) {
    const tag = el.localName
    const kindByTag: Record<string, SourceKind> = {
      TextSource: 'text',
      PDFSource: 'pdf',
      PictureSource: 'picture',
      AudioSource: 'audio',
      VideoSource: 'video',
    }
    const kind = kindByTag[tag]
    if (!kind) {
      this.warn('aviso', tr(`Unknown document type <${tag}>: it was skipped.`, `Tipo de documento desconocido <${tag}>: se omitió.`))
      return
    }
    const id = guidOf(el)
    const source: Source = {
      id,
      kind,
      name: attr(el, 'name') ?? '',
      description: description(el),
      transcripts: [],
      selectionIds: [],
      noteIds: [],
      variableValues: kids(el, 'VariableValue').map(readVariableValue),
      createdBy: normGuid(attr(el, 'creatingUser')) || undefined,
      created: attr(el, 'creationDateTime'),
    }
    this.project.sources[id] = source
    this.project.sourceOrder.push(id)
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)

    if (kind === 'text') {
      const { text, file } = await this.readPlainText(el)
      source.textFile = file
      source.richFile = this.resolveFile(attr(el, 'richTextPath'))
      this.attachText(source, text, kids(el, 'PlainTextSelection'))
    } else {
      source.mediaFile = this.resolveFile(attr(el, 'path'))
      if (source.mediaFile && source.mediaFile.status !== 'ok') {
        const { declaredPath, status } = source.mediaFile
        const base = this.project.basePath
        const outside = status === 'externo'
          const where = outside
            ? tr(
                `is outside the QDPX (${declaredPath}${base ? `, base folder "${base}"` : ''}). You will have to add it by hand`,
                `está fuera del QDPX (${declaredPath}${base ? `, carpeta base "${base}"` : ''}). Habrá que agregarlo a mano`,
              )
            : tr(`is not inside the QDPX (${declaredPath})`, `no está dentro del QDPX (${declaredPath})`)
        const name = source.name || tr('unnamed document', 'documento sin nombre')
        this.warn('aviso', tr(`The file of "${name}" ${where}.`, `El archivo de "${name}" ${where}.`), id)
      }
    }

    if (kind === 'pdf') {
      const rep = kid(el, 'Representation')
      if (rep) {
        const { text, file } = await this.readPlainText(rep)
        source.textFile = file
        this.attachText(source, text, kids(rep, 'PlainTextSelection'))
      }
      for (const s of kids(el, 'PDFSelection')) {
        this.addSelection(source, s, {
          kind: 'pdf',
          page: num(attr(s, 'page')),
          x1: num(attr(s, 'firstX')),
          y1: num(attr(s, 'firstY')),
          x2: num(attr(s, 'secondX')),
          y2: num(attr(s, 'secondY')),
        })
      }
    }

    if (kind === 'picture') {
      for (const s of kids(el, 'PictureSelection')) {
        this.addSelection(source, s, {
          kind: 'picture',
          x1: num(attr(s, 'firstX')),
          y1: num(attr(s, 'firstY')),
          x2: num(attr(s, 'secondX')),
          y2: num(attr(s, 'secondY')),
        })
      }
    }

    if (kind === 'audio' || kind === 'video') {
      for (const s of kids(el, kind === 'audio' ? 'AudioSelection' : 'VideoSelection')) {
        this.addSelection(source, s, { kind: 'av', beginMs: num(attr(s, 'begin')), endMs: num(attr(s, 'end')) })
      }
      for (const t of kids(el, 'Transcript')) await this.readTranscript(source, t)
      // ATLAS.ti exports audio/video with name="" and the real name in the transcript.
      if (!source.name && source.transcripts[0]?.name) source.name = source.transcripts[0].name
    }

    if (!source.name) source.name = tr(`Unnamed document (${kind})`, `Documento sin nombre (${kind})`)

    // Codings applied to the whole document.
    const whole = kids(el, 'Coding')
    if (whole.length) {
      const selId = `${id}#documento`
      const sel: Selection = {
        id: selId,
        sourceId: id,
        name: tr('(whole document)', '(documento completo)'),
        anchor: { kind: 'whole' },
        codingIds: [],
        noteIds: [],
      }
      this.project.selections[selId] = sel
      source.selectionIds.unshift(selId)
      for (const c of whole) this.addCoding(sel, c)
    }
  }

  private attachText(source: Source, text: string | undefined, selEls: El[]) {
    if (text === undefined) {
      if (source.textFile?.status === 'faltante') {
        this.warn(
          'error',
          tr(
            `The text of "${source.name}" is missing (${source.textFile.declaredPath}): its quotes cannot be placed.`,
            `Falta el texto de "${source.name}" (${source.textFile.declaredPath}): sus citas no se pueden ubicar.`,
          ),
          source.id,
        )
      }
      for (const s of selEls) {
        this.addSelection(source, s, { kind: 'text', start: 0, end: 0 }, num(attr(s, 'startPosition')), num(attr(s, 'endPosition')))
      }
      return
    }
    const raws: RawTextSelection[] = selEls.map((s) => ({
      id: guidOf(s),
      name: attr(s, 'name') ?? '',
      start: num(attr(s, 'startPosition')),
      end: num(attr(s, 'endPosition')),
    }))
    const resolved = resolveTextSelections(text, raws)
    source.text = resolved.text
    source.offsetMode = resolved.mode
    source.verification = resolved.verification
    resolved.selections.forEach((r, i) => {
      const sel = this.addSelection(source, selEls[i], { kind: 'text', start: r.start, end: r.end }, raws[i].start, raws[i].end)
      sel.check = r.check
      if (r.outOfRange) {
        const quote = shorten(sel.name)
        this.warn(
          'error',
          tr(`The quote "${quote}" falls outside the text of "${source.name}".`, `La cita "${quote}" queda fuera del texto de "${source.name}".`),
          sel.id,
        )
      }
    })
    const bad = resolved.selections.filter((r) => r.check === 'no-coincide').length
    if (bad) {
      this.warn(
        'aviso',
        tr(
          `${bad === 1 ? '1 quote' : `${bad} quotes`} in "${source.name}" ${bad === 1 ? 'does not match its' : 'do not match their'} saved text: check them.`,
          `${bad} cita(s) de "${source.name}" no coinciden con su texto guardado: revisar.`,
        ),
        source.id,
      )
    }
  }

  private addSelection(source: Source, el: El, anchor: Anchor, rawStart?: number, rawEnd?: number): Selection {
    const id = guidOf(el)
    const sel: Selection = {
      id,
      sourceId: source.id,
      name: attr(el, 'name') ?? '',
      description: description(el),
      anchor,
      raw: rawStart !== undefined && rawEnd !== undefined ? { start: rawStart, end: rawEnd } : undefined,
      codingIds: [],
      noteIds: [],
      createdBy: normGuid(attr(el, 'creatingUser')) || undefined,
      created: attr(el, 'creationDateTime'),
    }
    if (this.project.selections[id]) this.warn('aviso', tr(`Quote with a repeated GUID in "${source.name}".`, `Cita con GUID repetido en "${source.name}".`), id)
    this.project.selections[id] = sel
    source.selectionIds.push(id)
    for (const c of kids(el, 'Coding')) this.addCoding(sel, c)
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
    return sel
  }

  private addCoding(sel: Selection, el: El) {
    const id = guidOf(el) || `${sel.id}#${sel.codingIds.length}`
    const codeId = normGuid(attr(kid(el, 'CodeRef') ?? el, 'targetGUID'))
    if (!this.project.codes[codeId]) {
      const target = codeId || tr('no GUID', 'sin GUID')
      this.warn(
        'error',
        tr(`A coding points to a code that does not exist (${target}).`, `Una codificación apunta a un código que no existe (${target}).`),
        sel.id,
      )
      return
    }
    const coding: Coding = {
      id,
      codeId,
      selectionId: sel.id,
      createdBy: normGuid(attr(el, 'creatingUser')) || undefined,
      created: attr(el, 'creationDateTime'),
    }
    this.project.codings[id] = coding
    sel.codingIds.push(id)
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
  }

  private async readTranscript(source: Source, el: El) {
    const id = guidOf(el)
    const { text: rawText } = await this.readPlainText(el)
    const text = rawText?.replace(/\r\n?/g, '\n')
    const t: Transcript = {
      id,
      name: attr(el, 'name') ?? tr('Transcript', 'Transcripción'),
      text,
      syncPoints: kids(el, 'SyncPoint').map((sp) => ({
        id: guidOf(sp),
        timeMs: num(attr(sp, 'timeStamp')),
        position: text !== undefined ? positionToUtf16(text, num(attr(sp, 'position'))) : num(attr(sp, 'position')),
      })),
    }
    source.transcripts.push(t)
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
    const byId = new Map(t.syncPoints.map((sp) => [sp.id, sp]))
    for (const s of kids(el, 'TranscriptSelection')) {
      const from = byId.get(normGuid(attr(s, 'fromSyncPoint')))
      const to = byId.get(normGuid(attr(s, 'toSyncPoint')))
      if (!from || !to) {
        this.warn(
          'aviso',
          tr(
            `A quote in the transcript of "${source.name}" points to sync points that do not exist.`,
            `Una cita de la transcripción de "${source.name}" apunta a puntos de sincronización que no existen.`,
          ),
          guidOf(s),
        )
        continue
      }
      this.addSelection(source, s, {
        kind: 'transcript',
        transcriptId: id,
        start: from.position,
        end: to.position,
        beginMs: from.timeMs,
        endMs: to.timeMs,
      })
    }
  }

  // ── cases, links, groups, networks ──
  readCase(el: El) {
    const id = guidOf(el)
    const c: Case = {
      id,
      name: attr(el, 'name') ?? tr('Case', 'Caso'),
      description: description(el),
      codeIds: kids(el, 'CodeRef').map((r) => normGuid(attr(r, 'targetGUID'))),
      sourceIds: kids(el, 'SourceRef').map((r) => normGuid(attr(r, 'targetGUID'))),
      selectionIds: kids(el, 'SelectionRef').map((r) => normGuid(attr(r, 'targetGUID'))),
      variableValues: kids(el, 'VariableValue').map(readVariableValue),
    }
    this.project.cases[id] = c
  }

  readLink(el: El) {
    const id = guidOf(el)
    const link: Link = {
      id,
      name: attr(el, 'name'),
      direction: (attr(el, 'direction') as Link['direction']) ?? 'Associative',
      originId: normGuid(attr(el, 'originGUID')),
      targetId: normGuid(attr(el, 'targetGUID')),
      color: normColor(attr(el, 'color')),
      noteIds: [],
    }
    this.project.links[id] = link
    for (const nr of kids(el, 'NoteRef')) this.noteRef(id, nr)
  }

  readSet(el: El) {
    const id = guidOf(el)
    const member = (tag: string) => kids(el, tag).map((m) => normGuid(attr(m, 'targetGUID') ?? attr(m, 'guid')))
    const set: GroupSet = {
      id,
      name: attr(el, 'name') ?? tr('Group', 'Grupo'),
      description: description(el),
      codeIds: member('MemberCode'),
      sourceIds: member('MemberSource'),
      noteIds: member('MemberNote'),
    }
    this.project.sets[id] = set
  }

  readGraph(el: El) {
    const id = guidOf(el)
    const g: Graph = {
      id,
      name: attr(el, 'name') ?? tr('Network', 'Red'),
      vertices: kids(el, 'Vertex').map((v) => ({
        id: guidOf(v),
        representedId: normGuid(attr(v, 'representedGUID')) || undefined,
        name: attr(v, 'name'),
        x1: num(attr(v, 'firstX')),
        y1: num(attr(v, 'firstY')),
        x2: attr(v, 'secondX') !== undefined ? num(attr(v, 'secondX')) : undefined,
        y2: attr(v, 'secondY') !== undefined ? num(attr(v, 'secondY')) : undefined,
        shape: attr(v, 'shape'),
        color: normColor(attr(v, 'color')),
      })),
      edges: kids(el, 'Edge').map((e) => ({
        id: guidOf(e),
        representedId: normGuid(attr(e, 'representedGUID')) || undefined,
        name: attr(e, 'name'),
        fromVertexId: normGuid(attr(e, 'sourceVertex')),
        toVertexId: normGuid(attr(e, 'targetVertex')),
        direction: attr(e, 'direction'),
        color: normColor(attr(e, 'color')),
        lineStyle: attr(e, 'lineStyle'),
      })),
    }
    this.project.graphs[id] = g
  }

  // ── closing: linked memos and notices about interpretation ──
  finish() {
    const p = this.project
    const byId = (id: string): { noteIds: string[] } | undefined =>
      p.codes[id] ?? p.sources[id] ?? p.selections[id] ?? p.links[id] ?? undefined
    for (const { ownerId, noteId } of this.pendingNoteRefs) {
      const note = p.notes[noteId]
      if (!note) {
        this.warn('aviso', tr(`A linked memo does not exist in the project (${noteId}).`, `Un memo enlazado no existe en el proyecto (${noteId}).`), ownerId)
        continue
      }
      if (ownerId === '__project__') {
        p.projectNoteIds.push(noteId)
        continue
      }
      const owner = byId(ownerId)
      if (owner && !owner.noteIds.includes(noteId)) owner.noteIds.push(noteId)
      if (!note.targetIds.includes(ownerId)) note.targetIds.push(ownerId)
    }

    // Document variables in the style of ATLAS.ti: "attribute::value" groups.
    const attrSets = Object.values(p.sets).filter((s) => s.name.includes('::') && s.sourceIds.length > 0)
    if (attrSets.length) {
      const attrs = new Set(attrSets.map((s) => s.name.split('::')[0].trim()))
      const n = attrSets.length
      const list = [...attrs].join(', ')
      this.warn(
        'info',
        tr(
          `${n === 1 ? '1 document group looks like a variable' : `${n} document groups look like variables`} ("attribute::value"): ${list}. Later on you will be able to turn them into typed variables.`,
          `${n} grupo(s) de documentos parecen variables ("atributo::valor"): ${list}. Más adelante se podrán convertir en variables con tipo.`,
        ),
      )
    }
    // Hierarchy flattened into the code name ("Parent::Child").
    const flat = Object.values(p.codes).filter((c) => c.name.includes('::') && !c.parentId)
    if (flat.length) {
      const n = flat.length
      this.warn(
        'info',
        tr(
          `${n === 1 ? '1 code uses' : `${n} codes use`} "::" in the name (a hierarchy flattened by ATLAS.ti). They are shown as they are.`,
          `${n} código(s) usan "::" en el nombre (jerarquía aplanada de ATLAS.ti). Se muestran tal cual.`,
        ),
      )
    }
    // NVivo: one quote per coding, with the same range.
    const keyCount = new Map<string, number>()
    for (const s of Object.values(p.selections)) {
      if (s.anchor.kind !== 'text') continue
      const k = `${s.sourceId}:${s.anchor.start}:${s.anchor.end}`
      keyCount.set(k, (keyCount.get(k) ?? 0) + 1)
    }
    const dupes = [...keyCount.values()].filter((n) => n > 1).reduce((a, n) => a + n - 1, 0)
    if (dupes) {
      this.warn(
        'info',
        tr(
          `${dupes === 1 ? '1 quote repeats' : `${dupes} quotes repeat`} exactly the range of another (this is how NVivo exports: one quote per code). They are shown grouped.`,
          `${dupes} cita(s) repiten exactamente el rango de otra (es como exporta NVivo: una cita por código). Se muestran agrupadas.`,
        ),
      )
    }
    // Interpretation of positions different from the standard's.
    for (const s of Object.values(p.sources)) {
      const m = s.offsetMode
      if (!m) continue
      const parts: string[] = []
      if (m.newline === 'raw') parts.push(tr('\\r\\n line breaks count as 2 characters', 'los saltos de línea \\r\\n cuentan como 2 caracteres'))
      if (m.unit === 'utf16') parts.push(tr('positions are in UTF-16 units', 'las posiciones están en unidades UTF-16'))
      if (m.end === 'inclusive') parts.push(tr('the end position is inclusive', 'la posición final es inclusiva'))
      if (parts.length) {
        const list = parts.join(', ')
        this.warn('info', tr(`In "${s.name}" ${list}: it was adjusted automatically.`, `En "${s.name}" ${list}: se ajustó automáticamente.`), s.id)
      }
    }
  }

  report(fileName: string, kind: ImportReport['kind'], namespace?: string, qdeEntry?: string): ImportReport {
    const p = this.project
    const sels = Object.values(p.selections)
    const v = { checked: 0, ok: 0, mismatched: 0, unverifiable: 0 }
    for (const s of sels) {
      if (s.anchor.kind !== 'text') continue
      if (s.check === 'ok') v.ok++
      else if (s.check === 'no-coincide') v.mismatched++
      else v.unverifiable++
    }
    v.checked = v.ok + v.mismatched
    return {
      fileName,
      kind,
      vendor: p.vendor,
      namespace,
      qdeEntry,
      counts: countsOf(p),
      verification: v,
      warnings: this.warnings,
      notCarriedByStandard: NOT_CARRIED[p.vendor],
    }
  }
}

function readVariableValue(el: El): VariableValue {
  const variableId = normGuid(attr(kid(el, 'VariableRef') ?? el, 'targetGUID'))
  const pick = (tag: string) => textOf(kid(el, tag))
  let value: VariableValue['value'] = null
  const t = pick('TextValue')
  const b = pick('BooleanValue')
  const i = pick('IntegerValue')
  const f = pick('FloatValue')
  const d = pick('DateValue') ?? pick('DateTimeValue')
  if (t !== undefined) value = t
  else if (b !== undefined) value = b.trim().toLowerCase() === 'true'
  else if (i !== undefined) value = num(i)
  else if (f !== undefined) value = num(f)
  else if (d !== undefined) value = d
  return { variableId, value }
}

function normColor(c: string | undefined): string | undefined {
  if (!c) return undefined
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim())
  if (!m) return undefined
  let hex = m[1]
  if (hex.length === 3) hex = hex.split('').map((x) => x + x).join('')
  return `#${hex.toLowerCase()}`
}

function shorten(s: string, n = 60): string {
  return s.length > n ? `${s.slice(0, n)}…` : s
}

// ───────────────────────── loose codebook (.qdc) ─────────────────────────

function importCodebookOnly(root: El, fileName: string, archive: ZipArchive, warnings: Warning[]): ImportResult {
  const ns = root.namespaceURI ?? undefined
  if (ns !== CODEBOOK_NS) {
    const found = ns ?? tr('none', 'ninguno')
    warnings.push({
      level: 'aviso',
      message: tr(`Unexpected namespace in the codebook: "${found}".`, `Namespace inesperado en el libro de códigos: "${found}".`),
    })
  }
  const origin = attr(root, 'origin') ?? ''
  const project: Project = {
    name: fileName.replace(/\.[^.]+$/, ''),
    origin,
    vendor: detectVendor(origin),
    users: {},
    codes: {},
    rootCodeIds: [],
    sources: {},
    sourceOrder: [],
    selections: {},
    codings: {},
    notes: {},
    projectNoteIds: [],
    sets: {},
    links: {},
    variables: {},
    cases: {},
    graphs: {},
    report: undefined as unknown as ImportReport,
  }
  const ctx = new Ctx(project, archive, warnings)
  ctx.readCodes(kid(root, 'Codes'))
  for (const s of kids(kid(root, 'Sets') ?? root, 'Set')) ctx.readSet(s)
  ctx.finish()
  project.report = ctx.report(fileName, 'libro-de-codigos', ns)
  return { project, archive }
}
