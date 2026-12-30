// Conversion between the in-memory model and the SQLite rows.

import type { Anchor, Code, Coding, Note, Selection, Source } from '../qdpx/model.ts'
import type { Param, Row, Stmt } from './db.ts'

type RowIn = Record<string, Param | undefined | boolean>

const json = (v: unknown): string | null => (v === undefined ? null : JSON.stringify(v))
const parse = <T>(v: unknown): T | undefined => (typeof v === 'string' && v ? (JSON.parse(v) as T) : undefined)
const str = (v: unknown): string | undefined => (v === null || v === undefined ? undefined : String(v))
const numOrU = (v: unknown): number | undefined => (v === null || v === undefined ? undefined : Number(v))

/**
 * INSERT; with upsert, updates the existing row in place (ON CONFLICT DO UPDATE).
 * Never use INSERT OR REPLACE: it deletes the row and, with foreign keys, takes the codings of the code or the
 * quote with it in cascade.
 */
export function insertSql(table: string, row: RowIn, upsert = false): Stmt {
  const cols = Object.keys(row)
  const params = cols.map((c) => {
    const v = row[c]
    if (v === undefined) return null
    if (typeof v === 'boolean') return v ? 1 : 0
    return v
  })
  let sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`
  if (upsert) {
    const set = cols.filter((c) => c !== 'id' && c !== 'sort').map((c) => `${c} = excluded.${c}`)
    sql += ` ON CONFLICT(id) DO UPDATE SET ${set.join(', ')}`
  }
  return { sql, params }
}

// ── code ──
export function codeRow(c: Code, sort: number): RowIn {
  return { id: c.id, name: c.name, color: c.color, description: c.description, is_codable: c.isCodable, parent_id: c.parentId, sort }
}
export function codeFromRow(r: Row): Code {
  return {
    id: String(r.id),
    name: String(r.name),
    color: str(r.color),
    description: str(r.description),
    isCodable: Number(r.is_codable) !== 0,
    parentId: str(r.parent_id),
    childIds: [],
    noteIds: [],
  }
}

// ── document ──
export function documentRow(s: Source, sort: number): RowIn {
  return {
    id: s.id,
    kind: s.kind,
    name: s.name,
    description: s.description,
    plain_text: s.text,
    text_file_json: json(s.textFile),
    rich_file_json: json(s.richFile),
    media_file_json: json(s.mediaFile),
    offset_mode_json: json(s.offsetMode),
    verification_json: json(s.verification),
    variables_json: s.variableValues.length ? json(s.variableValues) : null,
    created_by: s.createdBy,
    created_at: s.created,
    sort,
  }
}
export function documentFromRow(r: Row): Source {
  return {
    id: String(r.id),
    kind: r.kind as Source['kind'],
    name: String(r.name),
    description: str(r.description),
    text: r.plain_text === null || r.plain_text === undefined ? undefined : String(r.plain_text),
    textFile: parse(r.text_file_json),
    richFile: parse(r.rich_file_json),
    mediaFile: parse(r.media_file_json),
    offsetMode: parse(r.offset_mode_json),
    verification: parse(r.verification_json),
    variableValues: parse(r.variables_json) ?? [],
    createdBy: str(r.created_by),
    created: str(r.created_at),
    transcripts: [],
    selectionIds: [],
    noteIds: [],
  }
}

// ── quote ──
export function quotationRow(q: Selection, sort: number, textSnapshot?: string): RowIn {
  const a = q.anchor
  const row: RowIn = {
    id: q.id,
    document_id: q.sourceId,
    name: q.name,
    description: q.description,
    anchor_kind: a.kind,
    raw_start: q.raw?.start,
    raw_end: q.raw?.end,
    check_status: q.check,
    text_snapshot: textSnapshot,
    created_by: q.createdBy,
    created_at: q.created,
    sort,
  }
  switch (a.kind) {
    case 'text':
      Object.assign(row, { char_start: a.start, char_end: a.end })
      break
    case 'pdf':
      Object.assign(row, { page: a.page, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 })
      break
    case 'picture':
      Object.assign(row, { x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 })
      break
    case 'av':
      Object.assign(row, { begin_ms: a.beginMs, end_ms: a.endMs })
      break
    case 'transcript':
      Object.assign(row, { transcript_id: a.transcriptId, char_start: a.start, char_end: a.end, begin_ms: a.beginMs, end_ms: a.endMs })
      break
  }
  return row
}
export function quotationFromRow(r: Row): Selection {
  const kind = String(r.anchor_kind)
  const n = (k: string) => Number(r[k] ?? 0)
  let anchor: Anchor
  switch (kind) {
    case 'text':
      anchor = { kind: 'text', start: n('char_start'), end: n('char_end') }
      break
    case 'pdf':
      anchor = { kind: 'pdf', page: n('page'), x1: n('x1'), y1: n('y1'), x2: n('x2'), y2: n('y2') }
      break
    case 'picture':
      anchor = { kind: 'picture', x1: n('x1'), y1: n('y1'), x2: n('x2'), y2: n('y2') }
      break
    case 'av':
      anchor = { kind: 'av', beginMs: n('begin_ms'), endMs: n('end_ms') }
      break
    case 'transcript':
      anchor = {
        kind: 'transcript',
        transcriptId: String(r.transcript_id),
        start: n('char_start'),
        end: n('char_end'),
        beginMs: numOrU(r.begin_ms),
        endMs: numOrU(r.end_ms),
      }
      break
    default:
      anchor = { kind: 'whole' }
  }
  const rs = numOrU(r.raw_start)
  const re = numOrU(r.raw_end)
  return {
    id: String(r.id),
    sourceId: String(r.document_id),
    name: str(r.name) ?? '',
    description: str(r.description),
    anchor,
    raw: rs !== undefined && re !== undefined ? { start: rs, end: re } : undefined,
    codingIds: [],
    noteIds: [],
    createdBy: str(r.created_by),
    created: str(r.created_at),
    check: str(r.check_status) as Selection['check'],
  }
}

// ── coding and memo ──
export function codingRow(c: Coding): RowIn {
  return { id: c.id, quotation_id: c.selectionId, code_id: c.codeId, created_by: c.createdBy, created_at: c.created }
}
export function codingFromRow(r: Row): Coding {
  return { id: String(r.id), selectionId: String(r.quotation_id), codeId: String(r.code_id), createdBy: str(r.created_by), created: str(r.created_at) }
}
export function memoRow(n: Note, sort: number): RowIn {
  return { id: n.id, name: n.name, text: n.text, description: n.description, created_by: n.createdBy, created_at: n.created, sort }
}
export function memoFromRow(r: Row): Note {
  return {
    id: String(r.id),
    name: String(r.name),
    text: String(r.text ?? ''),
    description: str(r.description),
    createdBy: str(r.created_by),
    created: str(r.created_at),
    targetIds: [],
  }
}

export { json, parse, str }
