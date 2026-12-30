// Save a whole project in SQLite (on import) and load it again.

import type { Case, Graph, GroupSet, ImportReport, Link, Project, Variable } from '../qdpx/model.ts'
import { tr } from '../i18n.ts'
import type { Db, Stmt } from './db.ts'
import {
  codeFromRow,
  codeRow,
  codingFromRow,
  codingRow,
  documentFromRow,
  documentRow,
  insertSql,
  json,
  memoFromRow,
  memoRow,
  parse,
  quotationFromRow,
  quotationRow,
  str,
} from './rows.ts'
import { NUMBERING_TABLE, numbersFromRows, numbersToSql, withNumbers } from './numbers.ts'
import { SCHEMA, SCHEMA_VERSION } from './schema.ts'

const PROJECT = '__project__'

export function schemaStatements(): Stmt[] {
  return SCHEMA.split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith('PRAGMA'))
    .map((sql) => ({ sql }))
}

/** Writes the whole project to an empty database, in a single transaction. */
export async function saveProject(db: Db, p: Project, projectId: string): Promise<void> {
  const st: Stmt[] = [...schemaStatements()]
  st.push(insertSql('meta', { key: 'schema_version', value: String(SCHEMA_VERSION) }))
  st.push(insertSql('meta', { key: 'imported_at', value: new Date().toISOString() }))
  st.push(
    insertSql('project', {
      id: projectId,
      name: p.name,
      origin: p.origin,
      vendor: p.vendor,
      description: p.description,
      base_path: p.basePath,
      created_at: p.created,
      modified_at: p.modified,
      report_json: json(p.report),
    }),
  )
  for (const u of Object.values(p.users)) st.push(insertSql('app_user', { id: u.id, name: u.name }))

  // Codes: parents before children (foreign key parent_id).
  let sort = 0
  const walk = (id: string) => {
    const c = p.codes[id]
    if (!c) return
    st.push(insertSql('code', codeRow(c, sort++)))
    c.childIds.forEach(walk)
  }
  p.rootCodeIds.forEach(walk)

  p.sourceOrder.forEach((sid, i) => {
    const s = p.sources[sid]
    st.push(insertSql('document', documentRow(s, i)))
    for (const t of s.transcripts) {
      st.push(insertSql('transcript', { id: t.id, document_id: s.id, name: t.name, plain_text: t.text, sync_json: json(t.syncPoints) }))
    }
    s.selectionIds.forEach((qid, j) => {
      const q = p.selections[qid]
      if (!q) return
      const snapshot = q.anchor.kind === 'text' && s.text ? s.text.slice(q.anchor.start, q.anchor.end) : undefined
      st.push(insertSql('quotation', quotationRow(q, j, snapshot)))
    })
  })
  for (const c of Object.values(p.codings)) st.push(insertSql('coding', codingRow(c)))

  Object.values(p.notes).forEach((n, i) => {
    st.push(insertSql('memo', memoRow(n, i)))
    for (const t of n.targetIds) st.push(insertSql('memo_link', { memo_id: n.id, target_id: t }))
  })
  for (const nid of p.projectNoteIds) st.push(insertSql('memo_link', { memo_id: nid, target_id: PROJECT }))

  for (const g of Object.values(p.sets)) {
    st.push(
      insertSql('entity_group', {
        id: g.id,
        name: g.name,
        description: g.description,
        members_json: json({ codeIds: g.codeIds, sourceIds: g.sourceIds, noteIds: g.noteIds }),
      }),
    )
  }
  for (const l of Object.values(p.links)) {
    st.push(insertSql('link', { id: l.id, name: l.name, direction: l.direction, origin_id: l.originId, target_id: l.targetId, color: l.color }))
    for (const nid of l.noteIds) st.push(insertSql('memo_link', { memo_id: nid, target_id: l.id }))
  }
  for (const v of Object.values(p.variables)) st.push(insertSql('variable', { id: v.id, name: v.name, type: v.type, description: v.description }))
  for (const c of Object.values(p.cases)) st.push(insertSql('case_', { id: c.id, json: json(c) }))
  for (const g of Object.values(p.graphs)) st.push(insertSql('network', { id: g.id, json: json(g) }))

  st.push(...numbersToSql(withNumbers(p).project.numbers ?? {}))

  await db.batch(st)
}

export interface StoredProjectInfo {
  id: string
  name: string
  origin?: string
  vendor?: string
  documents: number
  quotations: number
  codes: number
  memos: number
  /** when it was imported into this app */
  importedAt?: string
  /** last change made here (undefined if it has not been edited) */
  lastChange?: string
}

export async function readInfo(db: Db): Promise<StoredProjectInfo | undefined> {
  const [row] = await db.all('SELECT id, name, origin, vendor FROM project LIMIT 1')
  if (!row) return undefined
  const count = async (t: string, where = '') => Number((await db.all(`SELECT COUNT(*) AS n FROM ${t} ${where}`))[0].n)
  const [last] = await db.all('SELECT ts FROM event_log ORDER BY seq DESC LIMIT 1')
  const [imported] = await db.all("SELECT value FROM meta WHERE key = 'imported_at'")
  return {
    id: String(row.id),
    name: String(row.name),
    origin: str(row.origin),
    vendor: str(row.vendor),
    documents: await count('document'),
    quotations: await count('quotation', "WHERE anchor_kind <> 'whole'"),
    codes: await count('code'),
    memos: await count('memo'),
    importedAt: str(imported?.value),
    lastChange: str(last?.ts),
  }
}

/** Rebuilds the project in memory from the database. */
export async function loadProject(db: Db): Promise<{ project: Project; projectId: string }> {
  const [pr] = await db.all('SELECT * FROM project LIMIT 1')
  if (!pr) throw new Error(tr('The database does not contain a project.', 'La base no contiene un proyecto.'))
  const report = parse<ImportReport>(pr.report_json) as ImportReport

  const project: Project = {
    name: String(pr.name),
    origin: str(pr.origin) ?? '',
    vendor: (str(pr.vendor) ?? 'otro') as Project['vendor'],
    description: str(pr.description),
    basePath: str(pr.base_path),
    created: str(pr.created_at),
    modified: str(pr.modified_at),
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
    report,
  }

  for (const r of await db.all('SELECT * FROM app_user')) project.users[String(r.id)] = { id: String(r.id), name: String(r.name) }

  const codes = (await db.all('SELECT * FROM code ORDER BY sort, rowid')).map(codeFromRow)
  for (const c of codes) project.codes[c.id] = c
  for (const c of codes) {
    if (c.parentId && project.codes[c.parentId]) project.codes[c.parentId].childIds.push(c.id)
    else project.rootCodeIds.push(c.id)
  }

  for (const r of await db.all('SELECT * FROM document ORDER BY sort, rowid')) {
    const s = documentFromRow(r)
    project.sources[s.id] = s
    project.sourceOrder.push(s.id)
  }
  for (const r of await db.all('SELECT * FROM transcript ORDER BY rowid')) {
    const s = project.sources[String(r.document_id)]
    s?.transcripts.push({ id: String(r.id), name: str(r.name) ?? '', text: str(r.plain_text), syncPoints: parse(r.sync_json) ?? [] })
  }
  for (const r of await db.all('SELECT * FROM quotation ORDER BY document_id, sort, rowid')) {
    const q = quotationFromRow(r)
    project.selections[q.id] = q
    project.sources[q.sourceId]?.selectionIds.push(q.id)
  }
  for (const r of await db.all('SELECT * FROM coding ORDER BY rowid')) {
    const c = codingFromRow(r)
    project.codings[c.id] = c
    project.selections[c.selectionId]?.codingIds.push(c.id)
  }

  for (const r of await db.all('SELECT * FROM memo ORDER BY sort, rowid')) {
    const n = memoFromRow(r)
    project.notes[n.id] = n
  }
  for (const r of await db.all('SELECT * FROM link ORDER BY rowid')) {
    const l: Link = {
      id: String(r.id),
      name: str(r.name),
      direction: (str(r.direction) ?? 'Associative') as Link['direction'],
      originId: String(r.origin_id),
      targetId: String(r.target_id),
      color: str(r.color),
      noteIds: [],
    }
    project.links[l.id] = l
  }
  for (const r of await db.all('SELECT * FROM memo_link ORDER BY rowid')) {
    const noteId = String(r.memo_id)
    const target = String(r.target_id)
    const note = project.notes[noteId]
    if (!note) continue
    if (target === PROJECT) {
      project.projectNoteIds.push(noteId)
      continue
    }
    note.targetIds.push(target)
    const owner: { noteIds: string[] } | undefined =
      project.codes[target] ?? project.selections[target] ?? project.sources[target] ?? project.links[target]
    owner?.noteIds.push(noteId)
  }

  for (const r of await db.all('SELECT * FROM entity_group ORDER BY rowid')) {
    const m = parse<Pick<GroupSet, 'codeIds' | 'sourceIds' | 'noteIds'>>(r.members_json) ?? { codeIds: [], sourceIds: [], noteIds: [] }
    project.sets[String(r.id)] = { id: String(r.id), name: String(r.name), description: str(r.description), ...m }
  }
  for (const r of await db.all('SELECT * FROM variable ORDER BY rowid')) {
    const v: Variable = { id: String(r.id), name: String(r.name), type: r.type as Variable['type'], description: str(r.description) }
    project.variables[v.id] = v
  }
  for (const r of await db.all('SELECT json FROM case_ ORDER BY rowid')) {
    const c = parse<Case>(r.json)
    if (c) project.cases[c.id] = c
  }
  for (const r of await db.all('SELECT json FROM network ORDER BY rowid')) {
    const g = parse<Graph>(r.json)
    if (g) project.graphs[g.id] = g
  }

  // Projects from before there were fixed numbers get them now, in reading order: the ones they were already showing.
  await db.batch([{ sql: NUMBERING_TABLE }])
  project.numbers = numbersFromRows(await db.all('SELECT * FROM numbering'))
  const numbered = withNumbers(project)
  if (numbered.project !== project) await db.batch(numbersToSql(numbered.added))

  return { project: numbered.project, projectId: String(pr.id) }
}

