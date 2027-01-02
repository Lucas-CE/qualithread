// Bring in another coder's work: merge into the open project a .qdpx that someone else coded on their own (in this
// app, in ATLAS.ti or in NVivo), to then measure the agreement between the two.
//
// How things are matched (the identity is the GUID, not the name):
// - Documents: by GUID (if the text is the same); if that fails, by identical text; otherwise it is added as a new
//   document (with its files copied).
// - Codes: by GUID; if that fails, by full path ("Category › Code", ignoring case); otherwise it is created (with
//   its category already matched or created before).
// - Quotes and codings: added keeping their author. A quote with the same GUID, in the same document and the same
//   place, is the same quote; a coding with the same GUID (or the same code and author on the same quote) was
//   already there. Another person's codings on a shared quote are added separately, even if the code is the same:
//   they are the other coder's measurement.
// - Memos, variables, links between codes and groups: by GUID (variables and groups also by name); groups are
//   united (their members are added up). Networks and cases are not brought in.
// - Conflicts (same GUID with another name, definition or text): this project wins and it is reported.
// Everything is a single command with its inverse: it is undone in one step.

import { fullPath } from '../analysis/query.ts'
import { tr } from '../i18n.ts'
import type { Code, Coding, FileRef, GroupSet, Link, Note, Project, Selection, Source, User, Variable } from '../qdpx/model.ts'
import { newId } from './commands.ts'
import { PROJECT, type Command, type Op } from './ops.ts'
import { joinFinding, methodAsSection, remapStudyNote, studyAsPlainNote, studyData, studyOf } from './study.ts'

export interface MergeOptions {
  /** Name of the coder for what the file brings without an author (e.g. what was coded in this same app). */
  otherName: string
  /** If given, the codings of this project that have no author are put in this name. */
  ownName?: string
}

export interface MergeSummary {
  fileName: string
  documentos: { porGuid: number; porTexto: number; nuevos: number }
  codigos: { porGuid: number; porRuta: number; nuevos: number }
  citas: { nuevas: number; yaEstaban: number }
  codificaciones: { nuevas: number; yaEstaban: number }
  memos: { nuevos: number; yaEstaban: number }
  otros: { variables: number; vinculos: number; grupos: number }
  /** new codings per coder (name → count) */
  porCodificador: { name: string; n: number; nuevo: boolean }[]
  /** codings of this project without an author that go to ownName */
  propiasSinAutor: number
  /** the file brings codings without an author (they need a name) */
  otrasSinAutor: number
  conflictos: string[]
  noSeTraen: string[]
}

/** File that has to be copied from the other person's .qdpx to this project's storage. */
export interface FileToCopy {
  sourceId: string
  field: 'mediaFile' | 'richFile'
  zipEntry: string
}

export interface MergePlan {
  summary: MergeSummary
  command: Command
  files: FileToCopy[]
}

const norm = (s: string) => s.normalize('NFC').trim().toLowerCase()
/** Same place (whatever the order of the anchor's properties). */
const sameAnchor = (a: Selection['anchor'], b: Selection['anchor']) => {
  const key = (x: Selection['anchor']) => JSON.stringify(Object.entries(x).sort(([k1], [k2]) => k1.localeCompare(k2)))
  return key(a) === key(b)
}

/** User by name (reuses an existing one with that name, if any) or a new one. */
function userNamed(p: Project, added: Map<string, User>, name: string): { user: User; isNew: boolean } {
  const n = norm(name)
  const found = [...Object.values(p.users), ...added.values()].find((u) => norm(u.name) === n)
  if (found) return { user: found, isNew: false }
  return { user: { id: newId(), name: name.trim() }, isNew: true }
}

/**
 * Builds the merge of `other` (the other coder's project, just read from their .qdpx) into `p`.
 * It changes nothing: it returns the summary to show and the command to apply if the person confirms.
 */
export function planMerge(p: Project, other: Project, opts: MergeOptions, fileName = other.report.fileName): MergePlan {
  const doOps: Op[] = []
  const undoOps: Op[] = []
  const put = (o: Op, inverse: Op) => {
    doOps.push(o)
    undoOps.push(inverse)
  }
  const s: MergeSummary = {
    fileName,
    documentos: { porGuid: 0, porTexto: 0, nuevos: 0 },
    codigos: { porGuid: 0, porRuta: 0, nuevos: 0 },
    citas: { nuevas: 0, yaEstaban: 0 },
    codificaciones: { nuevas: 0, yaEstaban: 0 },
    memos: { nuevos: 0, yaEstaban: 0 },
    otros: { variables: 0, vinculos: 0, grupos: 0 },
    porCodificador: [],
    propiasSinAutor: 0,
    otrasSinAutor: 0,
    conflictos: [],
    noSeTraen: [],
  }
  const files: FileToCopy[] = []
  /** id in the other person's file → id in this project */
  const map = new Map<string, string>()
  const taken = (id: string) =>
    !!(p.sources[id] || p.codes[id] || p.selections[id] || p.codings[id] || p.notes[id] || p.sets[id] || p.links[id] || p.variables[id] || p.users[id])

  // ── users ──
  const addedUsers = new Map<string, User>()
  const userMap = new Map<string, string>()
  for (const u of Object.values(other.users)) {
    if (p.users[u.id]) {
      userMap.set(u.id, u.id)
      continue
    }
    // Another person with the same name (another computer): told apart with a number, as in ATLAS.ti.
    let name = u.name
    for (let k = 2; [...Object.values(p.users), ...addedUsers.values()].some((x) => norm(x.name) === norm(name)); k++) name = `${u.name} (${k})`
    const nu = { id: taken(u.id) ? newId() : u.id, name }
    addedUsers.set(nu.id, nu)
    userMap.set(u.id, nu.id)
  }
  // Author for what the file brings without one (not counting what was already in this project).
  const otherAnonymous = Object.values(other.codings).filter((c) => !c.createdBy && !other.selections[c.selectionId]?.createdBy && !p.codings[c.id]).length
  let anonymousId: string | undefined
  if (otherAnonymous) {
    const { user, isNew } = userNamed(p, addedUsers, opts.otherName.trim() || tr('Another coder', 'Otro codificador'))
    if (isNew) addedUsers.set(user.id, user)
    anonymousId = user.id
  }
  /** the user in this project (or nothing) */
  const mapUser = (createdBy: string | undefined) => (createdBy ? (userMap.get(createdBy) ?? createdBy) : undefined)
  /** author of a quote or coding: if it has none, the name given to the other coder */
  const author = (createdBy: string | undefined) => mapUser(createdBy) ?? anonymousId

  // ── variables (before the documents, which have values) ──
  const varByName = new Map(Object.values(p.variables).map((v) => [norm(v.name), v.id]))
  for (const v of Object.values(other.variables)) {
    if (p.variables[v.id]) map.set(v.id, v.id)
    else if (varByName.has(norm(v.name))) map.set(v.id, varByName.get(norm(v.name))!)
    else {
      const nv: Variable = { ...v, id: taken(v.id) ? newId() : v.id }
      map.set(v.id, nv.id)
      put({ op: 'putVariable', v: nv }, { op: 'delVariable', id: nv.id })
      s.otros.variables++
    }
  }

  // ── documents ──
  const byText = new Map<string, string>()
  for (const id of p.sourceOrder) {
    const t = p.sources[id]?.text
    if (t && !byText.has(t)) byText.set(t, id)
  }
  for (const id of other.sourceOrder) {
    const o = other.sources[id]
    if (!o) continue
    const mine = p.sources[o.id]
    if (mine && mine.kind === o.kind && (mine.text ?? '') === (o.text ?? '')) {
      map.set(o.id, o.id)
      s.documentos.porGuid++
      if (mine.name !== o.name)
        s.conflictos.push(
          tr(
            `The document “${mine.name}” is called “${o.name}” in the other file: “${mine.name}” is kept.`,
            `El documento «${mine.name}» se llama «${o.name}» en el otro archivo: se mantiene «${mine.name}».`,
          ),
        )
      continue
    }
    if (mine)
      s.conflictos.push(
        tr(
          `The document “${o.name}” has the same identifier as “${mine.name}” but different content: they are not merged.`,
          `El documento «${o.name}» tiene el mismo identificador que «${mine.name}» pero otro contenido: no se fusionan.`,
        ),
      )
    const sameText = o.text ? byText.get(o.text) : undefined
    if (sameText) {
      map.set(o.id, sameText)
      s.documentos.porTexto++
      continue
    }
    // New document: its quotes, memos and values are added later.
    const nid = taken(o.id) ? newId() : o.id
    map.set(o.id, nid)
    const ns: Source = {
      ...o,
      id: nid,
      selectionIds: [],
      noteIds: [],
      textFile: undefined,
      variableValues: o.variableValues.filter((vv) => map.has(vv.variableId)).map((vv) => ({ ...vv, variableId: map.get(vv.variableId)! })),
      createdBy: mapUser(o.createdBy),
    }
    // The files (PDF, audio, .docx) are copied before applying (see relinkFiles); if not, they stay as missing.
    for (const field of ['mediaFile', 'richFile'] as const) {
      const ref = o[field]
      if (!ref) continue
      if (ref.zipEntry && ref.status === 'ok') files.push({ sourceId: nid, field, zipEntry: ref.zipEntry })
      ns[field] = { ...ref, zipEntry: undefined, status: ref.status === 'externo' ? 'externo' : 'faltante' }
    }
    if (o.text) byText.set(o.text, nid)
    put({ op: 'putSource', s: ns }, { op: 'delSource', id: nid })
    s.documentos.nuevos++
  }

  // ── codes (parents before children) ──
  const byPath = new Map(Object.values(p.codes).map((c) => [norm(fullPath(p, c)), c.id]))
  const otherOrder: Code[] = []
  const walk = (id: string) => {
    const c = other.codes[id]
    if (!c || otherOrder.includes(c)) return
    otherOrder.push(c)
    c.childIds.forEach(walk)
  }
  other.rootCodeIds.forEach(walk)
  for (const c of Object.values(other.codes)) if (!otherOrder.includes(c)) otherOrder.push(c)
  for (const c of otherOrder) {
    const mine = p.codes[c.id]
    if (mine) {
      map.set(c.id, c.id)
      s.codigos.porGuid++
      if (mine.name !== c.name)
        s.conflictos.push(
          tr(
            `The code “${mine.name}” is called “${c.name}” in the other file: “${mine.name}” is kept.`,
            `El código «${mine.name}» se llama «${c.name}» en el otro archivo: se mantiene «${mine.name}».`,
          ),
        )
      else if ((mine.description ?? '').trim() !== (c.description ?? '').trim() && c.description?.trim())
        s.conflictos.push(
          tr(
            `The definition of “${mine.name}” is different in the other file: this project's is kept.`,
            `La definición de «${mine.name}» es distinta en el otro archivo: se mantiene la de este proyecto.`,
          ),
        )
      continue
    }
    const path = norm(fullPath(other, c))
    if (byPath.has(path)) {
      map.set(c.id, byPath.get(path)!)
      s.codigos.porRuta++
      continue
    }
    const nid = taken(c.id) ? newId() : c.id
    map.set(c.id, nid)
    const parentId = c.parentId ? map.get(c.parentId) : undefined
    const nc: Code = { ...c, id: nid, parentId, childIds: [], noteIds: [] }
    byPath.set(path, nid)
    put({ op: 'putCode', code: nc }, { op: 'delCode', id: nid })
    s.codigos.nuevos++
  }

  // ── quotes and codings ──
  const perCoder = new Map<string, number>()
  const pendingCodings: Coding[] = []
  const codingKey = (selId: string, codeId: string, by: string | undefined) => `${selId}|${codeId}|${by ?? ''}`
  const existingKeys = new Set(
    Object.values(p.codings).map((c) => codingKey(c.selectionId, c.codeId, c.createdBy ?? p.selections[c.selectionId]?.createdBy)),
  )
  for (const q of Object.values(other.selections)) {
    const sourceId = map.get(q.sourceId)
    if (!sourceId) continue
    const mine = p.selections[q.id]
    let selId: string
    if (mine && mine.sourceId === sourceId && sameAnchor(mine.anchor, q.anchor)) {
      selId = mine.id
      s.citas.yaEstaban++
    } else {
      if (mine)
        s.conflictos.push(
          tr(
            `The quote “${short(q.name)}” changed place in the other file: its version is added as a separate quote.`,
            `La cita «${short(q.name)}» cambió de lugar en el otro archivo: se agrega su versión como cita aparte.`,
          ),
        )
      selId = mine ? newId() : q.id
      const nq: Selection = { ...q, id: selId, sourceId, codingIds: [], noteIds: [], createdBy: author(q.createdBy) }
      put({ op: 'putQuotation', q: nq }, { op: 'delQuotation', id: selId })
      s.citas.nuevas++
    }
    map.set(q.id, selId)
    const qAuthor = author(q.createdBy)
    for (const cid of q.codingIds) {
      const c = other.codings[cid]
      const codeId = c && map.get(c.codeId)
      if (!c || !codeId) continue
      const by = c.createdBy ? author(c.createdBy) : qAuthor
      const same = p.codings[c.id]
      if ((same && same.selectionId === selId && same.codeId === codeId) || existingKeys.has(codingKey(selId, codeId, by))) {
        if (same) map.set(c.id, same.id)
        s.codificaciones.yaEstaban++
        continue
      }
      const nc: Coding = { ...c, id: same || taken(c.id) ? newId() : c.id, codeId, selectionId: selId, createdBy: by }
      map.set(c.id, nc.id)
      existingKeys.add(codingKey(selId, codeId, by))
      pendingCodings.push(nc)
      perCoder.set(by ?? '', (perCoder.get(by ?? '') ?? 0) + 1)
    }
  }
  for (const c of pendingCodings) put({ op: 'putCoding', c }, { op: 'delCoding', id: c.id })
  s.codificaciones.nuevas = pendingCodings.length

  // ── this project's codings without an author get a name ──
  const own = opts.ownName?.trim()
  const ownAnonymous = Object.values(p.codings).filter((c) => !c.createdBy && !p.selections[c.selectionId]?.createdBy)
  if (own && ownAnonymous.length) {
    const { user, isNew } = userNamed(p, addedUsers, own)
    if (isNew) addedUsers.set(user.id, user)
    for (const c of ownAnonymous) put({ op: 'putCoding', c: { ...c, createdBy: user.id } }, { op: 'putCoding', c })
    s.propiasSinAutor = ownAnonymous.length
  }

  // ── memos ──
  for (const n of Object.values(other.notes)) {
    const mine = p.notes[n.id]
    if (mine) {
      map.set(n.id, n.id)
      s.memos.yaEstaban++
      if (mine.text.trim() !== n.text.trim())
        s.conflictos.push(
          tr(
            `The memo “${mine.name}” has different text in the other file: this project's is kept.`,
            `El memo «${mine.name}» tiene otro texto en el otro archivo: se mantiene el de este proyecto.`,
          ),
        )
      continue
    }
    const nid = taken(n.id) ? newId() : n.id
    map.set(n.id, nid)
  }
  for (const n of Object.values(other.notes)) {
    const mine = p.notes[n.id]
    if (!mine) continue
    if (studyData(mine) && mine.name.trim() !== n.name.trim())
      s.conflictos.push(tr(`“${mine.name}” says “${n.name}” in the other file: this project's is kept.`, `«${mine.name}» dice «${n.name}» en el otro archivo: se mantiene el de este proyecto.`))
    const { note, add, differs } = joinFinding(mine, n, (id) => map.get(id))
    if (differs)
      s.conflictos.push(tr(`In “${mine.name}”, a phrase supports it in one file and does not fit in the other: this project's choice is kept.`, `En «${mine.name}», una frase lo sostiene en un archivo y no calza en el otro: se mantiene lo de este proyecto.`))
    if (add.length) put({ op: 'putNote', note }, { op: 'putNote', note: mine })
    for (const t of add) put({ op: 'putMemoLink', noteId: n.id, targetId: t }, { op: 'delMemoLink', noteId: n.id, targetId: t })
  }
  const hasStudy = !!studyOf(p)
  const hasMethod = Object.values(p.notes).some((n) => {
    const d = studyData(n)
    return d?.kind === 'section' && d.role
  })
  for (const n of Object.values(other.notes)) {
    if (p.notes[n.id]) continue
    const nid = map.get(n.id)!
    const moved = remapStudyNote(studyData(n)?.kind === 'study' ? (hasStudy ? studyAsPlainNote(n) : n) : hasMethod ? methodAsSection(n) : n, (id) => map.get(id))
    const nn: Note = { ...moved, id: nid, targetIds: [], createdBy: mapUser(n.createdBy) }
    put({ op: 'putNote', note: nn }, { op: 'delNote', id: nid })
    s.memos.nuevos++
    const targets = n.targetIds.map((t) => map.get(t)).filter((t): t is string => !!t)
    if (other.projectNoteIds.includes(n.id)) targets.push(PROJECT)
    for (const t of new Set(targets)) put({ op: 'putMemoLink', noteId: nid, targetId: t }, { op: 'delMemoLink', noteId: nid, targetId: t })
  }

  // ── links between codes ──
  const linkKey = (l: Pick<Link, 'originId' | 'targetId' | 'name'>) => `${l.originId}|${l.targetId}|${norm(l.name ?? '')}`
  const links = new Set(Object.values(p.links).map(linkKey))
  for (const l of Object.values(other.links)) {
    if (p.links[l.id]) continue
    const originId = map.get(l.originId)
    const targetId = map.get(l.targetId)
    if (!originId || !targetId) continue
    const nl: Link = { ...l, id: taken(l.id) ? newId() : l.id, originId, targetId, noteIds: [] }
    if (links.has(linkKey(nl))) continue
    links.add(linkKey(nl))
    put({ op: 'putLink', l: nl }, { op: 'delLink', id: nl.id })
    s.otros.vinculos++
  }

  // ── groups: union of members ──
  const setByName = new Map(Object.values(p.sets).map((g) => [norm(g.name), g.id]))
  const mapIds = (ids: string[]) => ids.map((id) => map.get(id)).filter((x): x is string => !!x)
  for (const g of Object.values(other.sets)) {
    const mineId = p.sets[g.id] ? g.id : setByName.get(norm(g.name))
    const mine = mineId ? p.sets[mineId] : undefined
    const members = { codeIds: mapIds(g.codeIds), sourceIds: mapIds(g.sourceIds), noteIds: mapIds(g.noteIds) }
    if (mine) {
      const union: GroupSet = {
        ...mine,
        codeIds: [...new Set([...mine.codeIds, ...members.codeIds])],
        sourceIds: [...new Set([...mine.sourceIds, ...members.sourceIds])],
        noteIds: [...new Set([...mine.noteIds, ...members.noteIds])],
      }
      if (union.codeIds.length + union.sourceIds.length + union.noteIds.length > mine.codeIds.length + mine.sourceIds.length + mine.noteIds.length) {
        put({ op: 'putSet', g: union }, { op: 'putSet', g: mine })
        s.otros.grupos++
      }
    } else {
      const ng: GroupSet = { ...g, id: taken(g.id) ? newId() : g.id, ...members }
      put({ op: 'putSet', g: ng }, { op: 'delSet', id: ng.id })
      s.otros.grupos++
    }
  }

  // ── what is not brought in ──
  const newGraphs = Object.keys(other.graphs).filter((id) => !p.graphs[id]).length
  if (newGraphs)
    s.noSeTraen.push(
      tr(
        `${newGraphs === 1 ? '1 network' : `${newGraphs} networks`} (networks are not merged; you can redo them here)`,
        `${newGraphs === 1 ? '1 red' : `${newGraphs} redes`} (las redes no se fusionan; se pueden rehacer aquí)`,
      ),
    )
  const newCases = Object.keys(other.cases).filter((id) => !p.cases[id]).length
  if (newCases) s.noSeTraen.push(`${newCases === 1 ? tr('1 case', '1 caso') : tr(`${newCases} cases`, `${newCases} casos`)}`)

  // Users first (the other objects name them) and last when undoing.
  const userOps: Op[] = [...addedUsers.values()].map((u) => ({ op: 'putUser', u }) as Op)
  const userUndo: Op[] = [...addedUsers.values()].map((u) => ({ op: 'delUser', id: u.id }) as Op)

  const names = (id: string) => addedUsers.get(id)?.name ?? p.users[id]?.name ?? tr('No author', 'Sin autor')
  s.porCodificador = [...perCoder].map(([id, n]) => ({ name: names(id), n, nuevo: addedUsers.has(id) })).sort((a, b) => b.n - a.n)
  s.otrasSinAutor = otherAnonymous

  const who = s.porCodificador.map((x) => x.name).join(', ') || tr('another coder', 'otro codificador')
  const file = fileName || tr('a .qdpx', 'un .qdpx')
  const added = s.codificaciones.nuevas
  const label = tr(
    `Bring in the work of ${who} from ${file} (${added} new ${added === 1 ? 'coding' : 'codings'})`,
    `Traer el trabajo de ${who} desde ${file} (${added} codificaciones nuevas)`,
  )
  return {
    summary: s,
    command: { label, do: [...userOps, ...doOps], undo: [...[...undoOps].reverse(), ...userUndo] },
    files,
  }
}

/** Changes in the command the references to the files already copied (key `${sourceId}:${field}` → new entry). */
export function relinkFiles(cmd: Command, copied: Map<string, string>): Command {
  const fix = (o: Op): Op => {
    if (o.op !== 'putSource') return o
    const s = { ...o.s }
    for (const field of ['mediaFile', 'richFile'] as const) {
      const entry = copied.get(`${s.id}:${field}`)
      const ref = s[field]
      if (entry && ref) s[field] = { ...ref, zipEntry: entry, status: 'ok' } satisfies FileRef
    }
    return { ...o, s }
  }
  return { ...cmd, do: cmd.do.map(fix) }
}

/** Is there anything to bring in? */
export function mergeIsEmpty(s: MergeSummary): boolean {
  return (
    s.documentos.nuevos + s.codigos.nuevos + s.citas.nuevas + s.codificaciones.nuevas + s.memos.nuevos + s.otros.variables + s.otros.vinculos + s.otros.grupos + s.propiasSinAutor ===
    0
  )
}

function short(name: string): string {
  const t = name.replace(/\s+/g, ' ').trim()
  return t.length > 50 ? `${t.slice(0, 50)}…` : t || tr('unnamed', 'sin nombre')
}
