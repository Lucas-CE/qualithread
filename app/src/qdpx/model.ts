// Internal model of a project imported from REFI-QDA (QDPX/QDC).
// All ids are the GUIDs of the file, normalized (lowercase, without braces), so it can be exported again without
// breaking references. Some keys and values are in Spanish: they are stored in saved projects and must not change.

import { tr } from '../i18n.ts'

export type Vendor = 'atlasti' | 'nvivo' | 'maxqda' | 'quirkos' | 'qualcoder' | 'otro'

export interface User {
  id: string
  name: string
}

export interface Code {
  id: string
  name: string
  color?: string
  description?: string
  /** false = folder or category that is not applied to quotes */
  isCodable: boolean
  parentId?: string
  childIds: string[]
  noteIds: string[]
}

export type SourceKind = 'text' | 'pdf' | 'picture' | 'audio' | 'video'

export interface FileRef {
  declaredPath: string
  scheme: 'internal' | 'relative' | 'absolute' | 'desconocido'
  /** Entry inside the ZIP, if the file comes with it */
  zipEntry?: string
  status: 'ok' | 'externo' | 'faltante'
}

/** How the text positions of a document were interpreted (detected per document). */
export interface OffsetMode {
  /** 'lf': \r\n counts as 1 character (ATLAS.ti); 'raw': as 2 */
  newline: 'lf' | 'raw'
  /** Unit of the positions: Unicode code point or UTF-16 unit */
  unit: 'codepoint' | 'utf16'
  /** Whether endPosition points after the last character (exclusive) or at the last one (inclusive) */
  end: 'exclusive' | 'inclusive'
}

export interface TextVerification {
  /** quotes with a name that could be compared with the text */
  checked: number
  ok: number
  /** quotes without text in the name: judged by word boundaries */
  unverifiable: number
  /** criterion used to choose the interpretation */
  method: 'nombres' | 'bordes-de-palabra' | 'sin-citas'
}

export interface Transcript {
  id: string
  name: string
  text?: string
  syncPoints: { id: string; timeMs: number; position: number }[]
}

export interface VariableValue {
  variableId: string
  value: string | number | boolean | null
}

export interface Source {
  id: string
  kind: SourceKind
  name: string
  description?: string
  /** Plain text in which the text quotes are anchored (already normalized according to offsetMode) */
  text?: string
  textFile?: FileRef
  richFile?: FileRef
  mediaFile?: FileRef
  transcripts: Transcript[]
  selectionIds: string[]
  noteIds: string[]
  variableValues: VariableValue[]
  createdBy?: string
  created?: string
  offsetMode?: OffsetMode
  verification?: TextVerification
}

export type Anchor =
  /** UTF-16 indices [start, end) over source.text, ready to use in JS */
  | { kind: 'text'; start: number; end: number }
  /** region on a PDF page, in PDF points from the bottom left; page from 0 */
  | { kind: 'pdf'; page: number; x1: number; y1: number; x2: number; y2: number }
  /** rectangle in pixels, from the top left */
  | { kind: 'picture'; x1: number; y1: number; x2: number; y2: number }
  /** audio/video segment in milliseconds */
  | { kind: 'av'; beginMs: number; endMs: number }
  /** fragment of a transcript, between two sync points */
  | { kind: 'transcript'; transcriptId: string; start: number; end: number; beginMs?: number; endMs?: number }
  /** coding applied to the whole document */
  | { kind: 'whole' }

export interface Coding {
  id: string
  codeId: string
  selectionId: string
  createdBy?: string
  created?: string
}

export interface Selection {
  id: string
  sourceId: string
  name: string
  description?: string
  anchor: Anchor
  /** positions just as they came in the file (for debugging and exporting again) */
  raw?: { start: number; end: number }
  codingIds: string[]
  noteIds: string[]
  createdBy?: string
  created?: string
  /** result of comparing the anchored text with the quote's name */
  check?: 'ok' | 'no-coincide' | 'sin-nombre'
}

export interface Note {
  id: string
  name: string
  text: string
  description?: string
  createdBy?: string
  created?: string
  /** ids of the objects this memo is linked to (codes, quotes, documents…) */
  targetIds: string[]
}

export interface GroupSet {
  id: string
  name: string
  description?: string
  codeIds: string[]
  sourceIds: string[]
  noteIds: string[]
}

export interface Link {
  id: string
  name?: string
  direction: 'Associative' | 'OneWay' | 'Bidirectional'
  originId: string
  targetId: string
  color?: string
  noteIds: string[]
}

export interface Variable {
  id: string
  name: string
  type: 'Text' | 'Boolean' | 'Integer' | 'Float' | 'Date' | 'DateTime'
  description?: string
}

export interface Case {
  id: string
  name: string
  description?: string
  codeIds: string[]
  sourceIds: string[]
  selectionIds: string[]
  variableValues: VariableValue[]
}

export interface Graph {
  id: string
  name: string
  vertices: {
    id: string
    representedId?: string
    name?: string
    x1: number
    y1: number
    x2?: number
    y2?: number
    shape?: string
    color?: string
  }[]
  edges: {
    id: string
    representedId?: string
    name?: string
    fromVertexId: string
    toVertexId: string
    direction?: string
    color?: string
    lineStyle?: string
  }[]
}

export interface Warning {
  level: 'info' | 'aviso' | 'error'
  message: string
  objectId?: string
}

export interface ImportReport {
  fileName: string
  /** 'nuevo': created in the app, without importing anything */
  kind: 'proyecto' | 'libro-de-codigos' | 'nuevo'
  vendor: Vendor
  namespace?: string
  qdeEntry?: string
  counts: {
    usuarios: number
    documentos: number
    citas: number
    codigos: number
    codificaciones: number
    memos: number
    grupos: number
    vinculos: number
    variables: number
    casos: number
    redes: number
  }
  /** text quotes only: those of PDF, image and audio have no text to compare with */
  verification: { checked: number; ok: number; mismatched: number; unverifiable: number }
  warnings: Warning[]
  /** What the REFI-QDA standard does not carry over from the source program */
  notCarriedByStandard: string[]
}

export interface Project {
  name: string
  origin: string
  vendor: Vendor
  description?: string
  basePath?: string
  created?: string
  modified?: string
  users: Record<string, User>
  codes: Record<string, Code>
  rootCodeIds: string[]
  sources: Record<string, Source>
  sourceOrder: string[]
  selections: Record<string, Selection>
  codings: Record<string, Coding>
  notes: Record<string, Note>
  /** memos linked to the project itself */
  projectNoteIds: string[]
  sets: Record<string, GroupSet>
  links: Record<string, Link>
  variables: Record<string, Variable>
  cases: Record<string, Case>
  graphs: Record<string, Graph>
  /** fixed numbers of documents and quotes (see store/numbers.ts); missing until the project is saved or opened */
  numbers?: Numbers
  report: ImportReport
}

/** By id of document or quote. scope: '' for documents; for quotes, the id of their document. */
export type Numbers = Record<string, { scope: string; n: number }>

/** Access to the binary files of the QDPX (PDF, images, audio, video, docx). */
export interface Archive {
  has(entry: string): boolean
  read(entry: string): Promise<Uint8Array>
}

export interface ImportResult {
  project: Project
  archive: Archive
}

/** Empty project, created from scratch in the app. */
export function newProject(name: string): Project {
  const zero = { usuarios: 0, documentos: 0, citas: 0, codigos: 0, codificaciones: 0, memos: 0, grupos: 0, vinculos: 0, variables: 0, casos: 0, redes: 0 }
  const now = new Date().toISOString()
  return {
    name: name.trim() || tr('Untitled project', 'Proyecto sin nombre'),
    origin: '',
    vendor: 'otro',
    created: now,
    modified: now,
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
    report: {
      fileName: '',
      kind: 'nuevo',
      vendor: 'otro',
      counts: zero,
      verification: { checked: 0, ok: 0, mismatched: 0, unverifiable: 0 },
      warnings: [],
      notCarriedByStandard: [],
    },
  }
}
