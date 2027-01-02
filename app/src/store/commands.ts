// Commands: what the person does (code, rename, merge, group…), each one expressed as the operations that do
// it and the operations that undo it (see ops.ts).

import type { Anchor, Code, Coding, GroupSet, Note, Project, Selection, Source, User, Variable, VariableValue } from '../qdpx/model.ts'
import { locale, tr } from '../i18n.ts'
import { pushGraphCleanup } from './network.ts'
import { PROJECT, uniq, type Command, type Op } from './ops.ts'

export function newId(): string {
  return crypto.randomUUID()
}

function now(): string {
  return new Date().toISOString()
}

/** Name of the quote: its text, trimmed the way ATLAS.ti does it (so the export can be verified). */
export function quotationName(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > 100 ? `${t.slice(0, 100)}…` : t
}

/** Of a PDF only the region is saved, so its name is the one place where its words stay: it is not trimmed like the others. */
export const pdfQuoteName = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 4000)

export interface Ctx {
  userId?: string
}

/** New text quote, with the given codes (can be none: a "free quote"). */
export function cmdCreateTextQuotation(
  p: Project,
  ctx: Ctx,
  sourceId: string,
  start: number,
  end: number,
  codeIds: string[],
  newCodes: Code[] = [],
): Command & { quotationId: string } {
  const text = p.sources[sourceId]?.text ?? ''
  return cmdCreateQuotation(p, ctx, sourceId, { kind: 'text', start, end }, quotationName(text.slice(start, end)), codeIds, newCodes)
}

/** Creates a quote with any anchor (text, PDF region or image region), coded with these codes. */
export function cmdCreateQuotation(
  p: Project,
  ctx: Ctx,
  sourceId: string,
  anchor: Anchor,
  name: string,
  codeIds: string[],
  newCodes: Code[] = [],
): Command & { quotationId: string } {
  const q: Selection = {
    id: newId(),
    sourceId,
    name,
    anchor,
    codingIds: [],
    noteIds: [],
    createdBy: ctx.userId,
    created: now(),
    check: 'ok',
  }
  const doOps: Op[] = newCodes.map((code) => ({ op: 'putCode', code }) as Op)
  doOps.push({ op: 'putQuotation', q })
  const undo: Op[] = [{ op: 'delQuotation', id: q.id }]
  for (const codeId of codeIds) {
    const c: Coding = { id: newId(), codeId, selectionId: q.id, createdBy: ctx.userId, created: now() }
    doOps.push({ op: 'putCoding', c })
    undo.unshift({ op: 'delCoding', id: c.id })
  }
  for (const code of newCodes) undo.push({ op: 'delCode', id: code.id })
  const what = anchor.kind === 'text' || anchor.kind === 'transcript' ? '' : anchor.kind === 'av' ? tr(' (segment)', ' (tramo)') : tr(' (region)', ' (región)')
  const names = codeIds.map((id) => p.codes[id]?.name ?? newCodes.find((c) => c.id === id)?.name).join(', ')
  const label = codeIds.length
    ? tr(`Code${what} with ${names}`, `Codificar${what} con ${names}`)
    : tr(`Mark a phrase${what}`, `Marcar una frase${what}`)
  return { label, do: doOps, undo, quotationId: q.id }
}

export function cmdAddCoding(p: Project, ctx: Ctx, quotationId: string, codeId: string, newCode?: Code): Command | null {
  const q = p.selections[quotationId]
  if (!q) return null
  if (q.codingIds.some((cid) => p.codings[cid]?.codeId === codeId)) return null
  const c: Coding = { id: newId(), codeId, selectionId: quotationId, createdBy: ctx.userId, created: now() }
  const doOps: Op[] = []
  const undo: Op[] = [{ op: 'delCoding', id: c.id }]
  if (newCode) {
    doOps.push({ op: 'putCode', code: newCode })
    undo.push({ op: 'delCode', id: newCode.id })
  }
  doOps.push({ op: 'putCoding', c })
  const name = newCode?.name ?? p.codes[codeId]?.name ?? tr('code', 'código')
  return { label: tr(`Code ${snippet(q.name)} with ${name}`, `Codificar ${snippet(q.name)} con ${name}`), do: doOps, undo }
}

/** Short name of a quote for the history: “first words…”. */
function snippet(name: string): string {
  const t = name.replace(/\s+/g, ' ').trim()
  if (!t) return tr('the quote', 'la cita')
  const short = t.length > 40 ? `${t.slice(0, 40).trimEnd()}…` : t
  return tr(`“${short}”`, `«${short}»`)
}

export function cmdRemoveCoding(p: Project, codingId: string): Command | null {
  const c = p.codings[codingId]
  if (!c) return null
  const q = p.selections[c.selectionId]
  const name = p.codes[c.codeId]?.name ?? tr('code', 'código')
  const from = snippet(q?.name ?? '')
  return {
    label: tr(`Remove ${name} from ${from}`, `Quitar ${name} de ${from}`),
    do: [{ op: 'delCoding', id: codingId }],
    undo: [{ op: 'putCoding', c }],
  }
}

export function cmdUpdateQuotation(p: Project, quotationId: string, patch: Partial<Pick<Selection, 'description' | 'name'>>): Command | null {
  const q = p.selections[quotationId]
  if (!q) return null
  const what = patch.description !== undefined && patch.description !== q.description ? tr('Comment on the quote', 'Comentar la cita') : tr('Rename the quote', 'Renombrar la cita')
  return { label: `${what} ${snippet(q.name)}`, do: [{ op: 'putQuotation', q: { ...q, ...patch } }], undo: [{ op: 'putQuotation', q }] }
}

type RegionAnchor = Extract<Anchor, { kind: 'pdf' | 'picture' }>

/**
 * Moves or resizes a region quote (PDF or image). If `name` is given it also renames it (when the quote was
 * named after the text it covered and now covers other text).
 */
export function cmdUpdateRegion(p: Project, quotationId: string, anchor: RegionAnchor, name?: string): Command | null {
  const q = p.selections[quotationId]
  if (!q || q.anchor.kind !== anchor.kind) return null
  const a = q.anchor as RegionAnchor
  if (JSON.stringify(a) === JSON.stringify(anchor) && (name === undefined || name === q.name)) return null
  const sameSize = Math.abs(a.x2 - a.x1) === Math.abs(anchor.x2 - anchor.x1) && Math.abs(a.y2 - a.y1) === Math.abs(anchor.y2 - anchor.y1)
  const shown = (name ?? q.name) || tr('unnamed', 'sin nombre')
  const label = sameSize ? tr(`Move region “${shown}”`, `Mover región «${shown}»`) : tr(`Adjust region “${shown}”`, `Ajustar región «${shown}»`)
  return { label, do: [{ op: 'putQuotation', q: { ...q, anchor, ...(name !== undefined ? { name } : {}) } }], undo: [{ op: 'putQuotation', q }] }
}

/** Deletes the quote with its codings and links to memos (the memos are kept). */
/** Links a memo again to what it had, in the same place of its list. */
export function relink(note: Note, targetId: string): Op[] {
  const link = (op: 'putMemoLink' | 'delMemoLink', t: string): Op => ({ op, noteId: note.id, targetId: t })
  const at = note.targetIds.indexOf(targetId)
  return [link('putMemoLink', targetId), ...(at < 0 ? [] : note.targetIds.slice(at + 1).flatMap((t) => [link('delMemoLink', t), link('putMemoLink', t)]))]
}

export function cmdDeleteQuotation(p: Project, quotationId: string): Command | null {
  const q = p.selections[quotationId]
  if (!q) return null
  const doOps: Op[] = []
  const undo: Op[] = [{ op: 'putQuotation', q }]
  for (const cid of q.codingIds) {
    const c = p.codings[cid]
    if (!c) continue
    doOps.push({ op: 'delCoding', id: cid })
    undo.push({ op: 'putCoding', c })
  }
  for (const nid of q.noteIds) {
    doOps.push({ op: 'delMemoLink', noteId: nid, targetId: q.id })
    undo.push(...relink(p.notes[nid], q.id))
  }
  const gone = new Set([q.id, ...pushLinkCleanup(p, new Set([q.id]), doOps, undo)])
  pushGraphCleanup(p, gone, new Map(), doOps, undo)
  doOps.push({ op: 'delQuotation', id: q.id })
  return { label: tr('Delete quote', 'Eliminar cita'), do: doOps, undo }
}

export function makeCode(name: string, parentId?: string, color?: string): Code {
  return { id: newId(), name: name.trim(), color, isCodable: true, parentId, childIds: [], noteIds: [] }
}

export function cmdCreateCode(code: Code): Command {
  return { label: tr(`Create code ${code.name}`, `Crear código ${code.name}`), do: [{ op: 'putCode', code }], undo: [{ op: 'delCode', id: code.id }] }
}

export function cmdUpdateCode(p: Project, codeId: string, patch: Partial<Pick<Code, 'name' | 'color' | 'description' | 'parentId'>>): Command | null {
  const code = p.codes[codeId]
  if (!code) return null
  // The history says what changed: that is how you can retrace how the codebook evolved.
  const changes: string[] = []
  if (patch.name !== undefined && patch.name !== code.name) changes.push(tr(`Rename code ${code.name} to ${patch.name}`, `Renombrar código ${code.name} a ${patch.name}`))
  if (patch.description !== undefined && patch.description !== code.description) {
    const name = patch.name ?? code.name
    changes.push(tr(`Edit the definition of ${name}`, `Editar la definición de ${name}`))
  }
  if ('parentId' in patch && patch.parentId !== code.parentId) {
    const parent = patch.parentId && (p.codes[patch.parentId]?.name ?? tr('another category', 'otra categoría'))
    changes.push(
      parent
        ? tr(`Move ${code.name} inside ${parent}`, `Mover ${code.name} dentro de ${parent}`)
        : tr(`Move ${code.name} to the top level`, `Mover ${code.name} al nivel superior`),
    )
  }
  if (patch.color !== undefined && patch.color !== code.color) changes.push(tr(`Change the color of ${code.name}`, `Cambiar el color de ${code.name}`))
  if (!changes.length) return null
  return { label: changes.join(' · '), do: [{ op: 'putCode', code: { ...code, ...patch } }], undo: [{ op: 'putCode', code }] }
}

/**
 * Deletes a code: removes its codings (the quotes stay, as in ATLAS.ti) and moves its subcodes up to the
 * parent's level.
 */
export function cmdDeleteCode(p: Project, codeId: string): Command | null {
  const code = p.codes[codeId]
  if (!code) return null
  const doOps: Op[] = []
  const undo: Op[] = []
  for (const childId of code.childIds) {
    const child = p.codes[childId]
    if (!child) continue
    doOps.push({ op: 'putCode', code: { ...child, parentId: code.parentId } })
    undo.push({ op: 'putCode', code: child })
  }
  for (const c of Object.values(p.codings)) {
    if (c.codeId !== codeId) continue
    doOps.push({ op: 'delCoding', id: c.id })
    undo.push({ op: 'putCoding', c })
  }
  for (const nid of code.noteIds) {
    doOps.push({ op: 'delMemoLink', noteId: nid, targetId: codeId })
    undo.push({ op: 'putMemoLink', noteId: nid, targetId: codeId })
  }
  pushMembership(p, 'codeIds', codeId, undefined, doOps, undo)
  const gone = new Set([codeId])
  for (const l of Object.values(p.links)) {
    if (l.originId !== codeId && l.targetId !== codeId) continue
    doOps.push({ op: 'delLink', id: l.id })
    undo.push({ op: 'putLink', l })
    gone.add(l.id)
  }
  pushGraphCleanup(p, gone, new Map(), doOps, undo)
  doOps.push({ op: 'delCode', id: codeId })
  // When undoing: first the code, then whatever depends on it.
  undo.unshift({ op: 'putCode', code: { ...code, childIds: [] } })
  return { label: tr(`Delete code ${code.name}`, `Eliminar código ${code.name}`), do: doOps, undo }
}

const normName = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase()

/** Project user with that name (ignoring case and extra spaces), if there is one. */
export function userByName(p: Project, name: string): User | undefined {
  const n = normName(name)
  return n ? Object.values(p.users).find((u) => normName(u.name) === n) : undefined
}

/**
 * Adds someone who codes in the project (what is coded from then on is in their name). If there is already a
 * user with that name it does nothing: that one has to be chosen.
 */
export function cmdAddUser(p: Project, name: string): (Command & { userId: string }) | null {
  const clean = name.replace(/\s+/g, ' ').trim()
  if (!clean || userByName(p, clean)) return null
  const u: User = { id: newId(), name: clean }
  return { label: tr(`Add coder ${clean}`, `Agregar codificador ${clean}`), do: [{ op: 'putUser', u }], undo: [{ op: 'delUser', id: u.id }], userId: u.id }
}

/**
 * Changes the name of a coder. Their work stays in their name (it is linked by id, not by name).
 * Does nothing if the name is empty, unchanged or already belongs to someone else in the project.
 */
export function cmdRenameUser(p: Project, id: string, name: string): Command | null {
  const u = p.users[id]
  const clean = name.replace(/\s+/g, ' ').trim()
  if (!u || !clean || clean === u.name) return null
  const other = userByName(p, clean)
  if (other && other.id !== id) return null
  return { label: tr(`Rename coder ${u.name} to ${clean}`, `Renombrar codificador ${u.name} a ${clean}`), do: [{ op: 'putUser', u: { ...u, name: clean } }], undo: [{ op: 'putUser', u }] }
}

/** What someone did in the project (to decide what happens to it before removing them). */
export interface UserWork {
  citas: number
  /** codings in their name (includes those without an author that belong to one of their quotes) */
  codificaciones: number
  memos: number
  documentos: number
  total: number
  /**
   * their codings on quotes created by someone else: these cannot be left "without an author" (a coding without
   * an author belongs to whoever created the quote, so they would pass to that person); someone has to take them
   */
  enCitasAjenas: number
}

const effectiveAuthor = (p: Project, c: Coding) => c.createdBy ?? p.selections[c.selectionId]?.createdBy

export function userWork(p: Project, id: string): UserWork {
  const citas = Object.values(p.selections).filter((q) => q.createdBy === id).length
  const codificaciones = Object.values(p.codings).filter((c) => effectiveAuthor(p, c) === id).length
  const memos = Object.values(p.notes).filter((n) => n.createdBy === id).length
  const documentos = Object.values(p.sources).filter((s) => s.createdBy === id).length
  const enCitasAjenas = Object.values(p.codings).filter((c) => {
    const q = p.selections[c.selectionId]?.createdBy
    return c.createdBy === id && !!q && q !== id
  }).length
  return { citas, codificaciones, memos, documentos, total: citas + codificaciones + memos + documentos, enCitasAjenas }
}

/**
 * Removes someone from the project. What they did (quotes, codings, memos and documents) goes to `to` or, if
 * `to` is null, is left without an author; if they did nothing, they are simply removed. If handing over their
 * work leaves a quote with the same code twice in the same person's name, only one is kept (as when bringing in
 * another person's work). All in a single undo step, which puts every author back exactly as it was.
 * Someone who coded another person's quotes cannot be left without an author (see UserWork.enCitasAjenas): null.
 */
export function cmdRemoveUser(p: Project, id: string, to: string | null = null): (Command & { merged: number }) | null {
  const u = p.users[id]
  if (!u || to === id || (to && !p.users[to])) return null
  if (!to && userWork(p, id).enCitasAjenas) return null
  const by = to ?? undefined
  const doOps: Op[] = []
  const undo: Op[] = []
  const set = (kind: 'quotation' | 'coding' | 'memo' | 'document', x: { id: string; createdBy?: string }) => {
    if (x.createdBy !== id) return
    doOps.push({ op: 'setAuthor', kind, id: x.id, by })
    undo.push({ op: 'setAuthor', kind, id: x.id, by: id })
  }
  for (const s of Object.values(p.sources)) set('document', s)
  for (const q of Object.values(p.selections)) set('quotation', q)
  for (const c of Object.values(p.codings)) set('coding', c)
  for (const n of Object.values(p.notes)) set('memo', n)

  // Repeated codings: same code on the same quote and, now, the same person (or both without an author).
  const after = (c: Coding) => {
    const a = effectiveAuthor(p, c)
    return a === id ? by : a
  }
  const kept = new Map<string, Coding>()
  const dupes: Coding[] = []
  // First the ones that already belonged to someone else (they stay), then those of the person leaving (merged if repeated).
  const codings = Object.values(p.codings).sort((a, b) => Number(effectiveAuthor(p, a) === id) - Number(effectiveAuthor(p, b) === id))
  for (const c of codings) {
    const key = `${c.selectionId}|${c.codeId}|${after(c) ?? ''}`
    if (!kept.has(key)) kept.set(key, c)
    else if (effectiveAuthor(p, c) === id) dupes.push(c)
  }
  for (const c of dupes) {
    doOps.push({ op: 'delCoding', id: c.id })
    undo.push({ op: 'putCoding', c })
  }

  doOps.push({ op: 'delUser', id })
  const heir = to ? p.users[to].name : ''
  const work = to
    ? tr(` (their work goes to ${heir})`, ` (su trabajo pasa a ${heir})`)
    : tr(' (their work is left without an author)', ' (su trabajo queda sin autor)')
  const what = doOps.length > 1 ? work : ''
  // When undoing: first the person and the merged codings, then the authors (a setAuthor on a coding that is not
  // back yet would do nothing).
  const restore = undo.filter((o) => o.op === 'putCoding')
  const authors = undo.filter((o) => o.op !== 'putCoding')
  return { label: tr(`Delete coder ${u.name}${what}`, `Eliminar codificador ${u.name}${what}`), do: doOps, undo: [{ op: 'putUser', u }, ...restore, ...authors], merged: dupes.length }
}

export function cmdCreateMemo(ctx: Ctx, name: string, linkTo?: string): Command & { noteId: string } {
  const note: Note = { id: newId(), name, text: '', createdBy: ctx.userId, created: now(), targetIds: [] }
  const doOps: Op[] = [{ op: 'putNote', note }]
  const undo: Op[] = [{ op: 'delNote', id: note.id }]
  if (linkTo) {
    doOps.push({ op: 'putMemoLink', noteId: note.id, targetId: linkTo })
    undo.unshift({ op: 'delMemoLink', noteId: note.id, targetId: linkTo })
  }
  return { label: tr(`Create memo ${name}`, `Crear memo ${name}`), do: doOps, undo, noteId: note.id }
}

export function cmdUpdateMemo(p: Project, noteId: string, patch: Partial<Pick<Note, 'name' | 'text'>>): Command | null {
  const note = p.notes[noteId]
  if (!note) return null
  return { label: tr(`Edit memo ${note.name}`, `Editar memo ${note.name}`), do: [{ op: 'putNote', note: { ...note, ...patch } }], undo: [{ op: 'putNote', note }] }
}

export function cmdDeleteMemo(p: Project, noteId: string): Command | null {
  const note = p.notes[noteId]
  if (!note) return null
  const doOps: Op[] = note.targetIds.map((t) => ({ op: 'delMemoLink', noteId, targetId: t }) as Op)
  if (p.projectNoteIds.includes(noteId)) doOps.push({ op: 'delMemoLink', noteId, targetId: PROJECT })
  const undo: Op[] = [{ op: 'putNote', note: { ...note, targetIds: [] } }, ...doOps.map((o) => ({ ...o, op: 'putMemoLink' }) as Op)]
  pushMembership(p, 'noteIds', noteId, undefined, doOps, undo)
  pushGraphCleanup(p, new Set([noteId]), new Map(), doOps, undo)
  doOps.push({ op: 'delNote', id: noteId })
  return { label: tr(`Delete memo ${note.name}`, `Eliminar memo ${note.name}`), do: doOps, undo }
}

/** Joins several commands into one (a single undo step). */
export function combine(label: string, cmds: (Command | null)[]): Command | null {
  const list = cmds.filter((c): c is Command => !!c)
  if (!list.length) return null
  return { label, do: list.flatMap((c) => c.do), undo: [...list].reverse().flatMap((c) => c.undo) }
}

/** Ids of a code and all its descendants (so a code is not moved inside itself). */
export function codeAndDescendants(p: Project, codeId: string): Set<string> {
  const out = new Set<string>()
  const walk = (id: string) => {
    if (out.has(id)) return
    out.add(id)
    p.codes[id]?.childIds.forEach(walk)
  }
  walk(codeId)
  return out
}

// ───────────────────────── documents ─────────────────────────

/** New text document (an interview), ready to add with cmdAddSources. */
export function makeTextSource(ctx: Ctx, name: string, text: string, richFile?: Source['richFile']): Source {
  return {
    id: newId(),
    kind: 'text',
    name: name.trim() || tr('Document', 'Documento'),
    text,
    richFile,
    transcripts: [],
    selectionIds: [],
    noteIds: [],
    variableValues: [],
    createdBy: ctx.userId,
    created: now(),
  }
}

export function cmdAddSources(sources: Source[]): Command | null {
  if (!sources.length) return null
  return {
    label:
      sources.length === 1
        ? tr(`Add document ${sources[0].name}`, `Agregar documento ${sources[0].name}`)
        : tr(`Add ${sources.length} documents`, `Agregar ${sources.length} documentos`),
    do: sources.map((s) => ({ op: 'putSource', s }) as Op),
    undo: [...sources].reverse().map((s) => ({ op: 'delSource', id: s.id }) as Op),
  }
}

export function cmdUpdateSource(p: Project, sourceId: string, patch: Partial<Pick<Source, 'name' | 'description'>>): Command | null {
  const s = p.sources[sourceId]
  if (!s) return null
  return { label: tr(`Edit document ${s.name}`, `Editar documento ${s.name}`), do: [{ op: 'putSource', s: { ...s, ...patch } }], undo: [{ op: 'putSource', s }] }
}

/**
 * Deletes a document with its quotes, codings and links to memos (the memos are kept).
 * Undoing restores it complete and in the same order.
 */
export function cmdDeleteSource(p: Project, sourceId: string): Command | null {
  const s = p.sources[sourceId]
  if (!s) return null
  const doOps: Op[] = []
  const undo: Op[] = [{ op: 'putSource', s: { ...s, selectionIds: [], noteIds: [] }, order: [...p.sourceOrder] }]
  for (const qid of s.selectionIds) {
    const q = p.selections[qid]
    if (!q) continue
    undo.push({ op: 'putQuotation', q: { ...q, codingIds: [], noteIds: [] } })
    for (const cid of q.codingIds) {
      const c = p.codings[cid]
      if (!c) continue
      doOps.push({ op: 'delCoding', id: cid })
      undo.push({ op: 'putCoding', c })
    }
    for (const nid of q.noteIds) {
      doOps.push({ op: 'delMemoLink', noteId: nid, targetId: qid })
      undo.push({ op: 'putMemoLink', noteId: nid, targetId: qid })
    }
    doOps.push({ op: 'delQuotation', id: qid })
  }
  for (const nid of s.noteIds) {
    doOps.push({ op: 'delMemoLink', noteId: nid, targetId: s.id })
    undo.push({ op: 'putMemoLink', noteId: nid, targetId: s.id })
  }
  pushMembership(p, 'sourceIds', s.id, undefined, doOps, undo)
  const linkIds = pushLinkCleanup(p, new Set([s.id, ...s.selectionIds]), doOps, undo)
  pushGraphCleanup(p, new Set([s.id, ...s.selectionIds, ...linkIds]), new Map(), doOps, undo)
  doOps.push({ op: 'delSource', id: s.id })
  return { label: tr(`Delete document ${s.name}`, `Eliminar documento ${s.name}`), do: doOps, undo }
}

/**
 * Removes the links that start or end at any of these objects, so none is left pointing at nothing. Returns
 * the ids of the removed links (the networks that draw them must be cleaned too).
 */
function pushLinkCleanup(p: Project, ids: Set<string>, doOps: Op[], undo: Op[]): string[] {
  const out: string[] = []
  for (const l of Object.values(p.links)) {
    if (!ids.has(l.originId) && !ids.has(l.targetId)) continue
    doOps.push({ op: 'delLink', id: l.id })
    undo.push({ op: 'putLink', l })
    out.push(l.id)
  }
  return out
}

/**
 * In each group that contains `id`, replaces it with `replacement` (or removes it if there is none).
 * Adds the operations to `doOps` and their inverses to `undo`.
 */
function pushMembership(p: Project, key: 'codeIds' | 'sourceIds' | 'noteIds', id: string, replacement: string | undefined, doOps: Op[], undo: Op[]) {
  for (const g of Object.values(p.sets)) {
    if (!g[key].includes(id)) continue
    const members = uniq(g[key].map((m) => (m === id ? replacement : m)).filter((m): m is string => !!m))
    doOps.push({ op: 'putSet', g: { ...g, [key]: members } })
    undo.push({ op: 'putSet', g })
  }
}

// ───────────────────────── project ─────────────────────────

export function cmdUpdateProject(p: Project, patch: { name?: string; description?: string }): Command | null {
  const name = patch.name?.trim() || p.name
  const description = patch.description === undefined ? p.description : patch.description.trim() || undefined
  if (name === p.name && description === p.description) return null
  return {
    label: name !== p.name ? tr(`Rename project to ${name}`, `Renombrar proyecto a ${name}`) : tr('Edit the project description', 'Editar descripción del proyecto'),
    do: [{ op: 'putProject', name, description }],
    undo: [{ op: 'putProject', name: p.name, description: p.description }],
  }
}

// ───────────────────────── merge codes ─────────────────────────

/** Codes that `fromId` can be merged with (not itself nor its descendants). */
export function mergeTargets(p: Project, fromId: string): Code[] {
  const blocked = codeAndDescendants(p, fromId)
  return Object.values(p.codes).filter((c) => !blocked.has(c.id))
}

/**
 * Merges the code `fromId` into `intoId`: its quotes go to `intoId` (without duplicating those that already had
 * it), and so do its subcodes, memos, groups and links; its definition is added at the end of the target's.
 * Then `fromId` is deleted. A single undo step.
 */
export function cmdMergeCodes(p: Project, fromId: string, intoId: string): Command | null {
  const from = p.codes[fromId]
  const into = p.codes[intoId]
  if (!from || !into || fromId === intoId || codeAndDescendants(p, fromId).has(intoId)) return null
  const doOps: Op[] = []
  const undo: Op[] = []

  // The target first: putCode replaces the whole code (its lists of children and memos) and the following
  // operations fill them in.
  const description = from.description
    ? into.description
      ? `${into.description}\n\n${from.name}: ${from.description}`
      : from.description
    : into.description
  doOps.push({ op: 'putCode', code: { ...into, description } })
  undo.push({ op: 'putCode', code: into })

  const already = new Set(Object.values(p.codings).filter((c) => c.codeId === intoId).map((c) => c.selectionId))
  let moved = 0
  for (const c of Object.values(p.codings)) {
    if (c.codeId !== fromId) continue
    if (already.has(c.selectionId)) doOps.push({ op: 'delCoding', id: c.id })
    else {
      doOps.push({ op: 'putCoding', c: { ...c, codeId: intoId } })
      already.add(c.selectionId)
      moved++
    }
    undo.push({ op: 'putCoding', c })
  }
  for (const childId of from.childIds) {
    const child = p.codes[childId]
    if (!child) continue
    doOps.push({ op: 'putCode', code: { ...child, parentId: intoId } })
    undo.push({ op: 'putCode', code: child })
  }
  for (const nid of from.noteIds) {
    if (!into.noteIds.includes(nid)) {
      doOps.push({ op: 'putMemoLink', noteId: nid, targetId: intoId })
      undo.push({ op: 'delMemoLink', noteId: nid, targetId: intoId })
    }
    doOps.push({ op: 'delMemoLink', noteId: nid, targetId: fromId })
    undo.push({ op: 'putMemoLink', noteId: nid, targetId: fromId })
  }
  pushMembership(p, 'codeIds', fromId, intoId, doOps, undo)
  const selfLinks = new Set<string>()
  const linksAfter = { ...p.links }
  for (const l of Object.values(p.links)) {
    if (l.originId !== fromId && l.targetId !== fromId) continue
    const originId = l.originId === fromId ? intoId : l.originId
    const targetId = l.targetId === fromId ? intoId : l.targetId
    // A link between the two merged codes would point at itself: it is removed.
    doOps.push(originId === targetId ? { op: 'delLink', id: l.id } : { op: 'putLink', l: { ...l, originId, targetId } })
    undo.push({ op: 'putLink', l })
    if (originId === targetId) {
      selfLinks.add(l.id)
      delete linksAfter[l.id]
    } else linksAfter[l.id] = { ...l, originId, targetId }
  }
  pushGraphCleanup(p, selfLinks, new Map([[fromId, intoId]]), doOps, undo, linksAfter)
  doOps.push({ op: 'delCode', id: fromId })
  undo.unshift({ op: 'putCode', code: { ...from, childIds: [] } })
  const label = tr(
    `Merge ${from.name} into ${into.name} (${moved} ${moved === 1 ? 'quote' : 'quotes'} moved)`,
    `Fusionar ${from.name} en ${into.name} (${moved} cita${moved === 1 ? '' : 's'} movida${moved === 1 ? '' : 's'})`,
  )
  return { label, do: doOps, undo }
}

// ───────────────────────── groups ─────────────────────────

export function makeSet(name: string, members: Partial<Pick<GroupSet, 'codeIds' | 'sourceIds' | 'noteIds'>> = {}): GroupSet {
  return { id: newId(), name: name.trim() || tr('Group', 'Grupo'), codeIds: [], sourceIds: [], noteIds: [], ...members }
}

export function cmdCreateSet(g: GroupSet): Command {
  return { label: tr(`Create group ${g.name}`, `Crear grupo ${g.name}`), do: [{ op: 'putSet', g }], undo: [{ op: 'delSet', id: g.id }] }
}

export function cmdUpdateSet(p: Project, setId: string, patch: Partial<Pick<GroupSet, 'name' | 'description' | 'codeIds' | 'sourceIds' | 'noteIds'>>): Command | null {
  const g = p.sets[setId]
  if (!g) return null
  return { label: tr(`Edit group ${g.name}`, `Editar grupo ${g.name}`), do: [{ op: 'putSet', g: { ...g, ...patch } }], undo: [{ op: 'putSet', g }] }
}

/** Adds or removes a member (code, document or memo) of a group. */
export function cmdToggleSetMember(p: Project, setId: string, key: 'codeIds' | 'sourceIds' | 'noteIds', id: string): Command | null {
  const g = p.sets[setId]
  if (!g) return null
  const has = g[key].includes(id)
  const cmd = cmdUpdateSet(p, setId, { [key]: has ? g[key].filter((m) => m !== id) : [...g[key], id] })
  const label = has ? tr(`Remove from group ${g.name}`, `Quitar del grupo ${g.name}`) : tr(`Add to group ${g.name}`, `Agregar al grupo ${g.name}`)
  return cmd && { ...cmd, label }
}

export function cmdDeleteSet(p: Project, setId: string): Command | null {
  const g = p.sets[setId]
  if (!g) return null
  return { label: tr(`Delete group ${g.name}`, `Eliminar grupo ${g.name}`), do: [{ op: 'delSet', id: setId }], undo: [{ op: 'putSet', g }] }
}

// ───────────────────────── document variables ─────────────────────────

export function makeVariable(name: string, type: Variable['type'] = 'Text'): Variable {
  return { id: newId(), name: name.trim() || 'Variable', type }
}

export function cmdCreateVariable(v: Variable): Command {
  return { label: tr(`Create variable ${v.name}`, `Crear variable ${v.name}`), do: [{ op: 'putVariable', v }], undo: [{ op: 'delVariable', id: v.id }] }
}

export function cmdUpdateVariable(p: Project, id: string, patch: Partial<Pick<Variable, 'name' | 'description'>>): Command | null {
  const v = p.variables[id]
  if (!v) return null
  return { label: tr(`Edit variable ${v.name}`, `Editar variable ${v.name}`), do: [{ op: 'putVariable', v: { ...v, ...patch } }], undo: [{ op: 'putVariable', v }] }
}

/** Deletes the variable and its values in every document. */
export function cmdDeleteVariable(p: Project, id: string): Command | null {
  const v = p.variables[id]
  if (!v) return null
  const doOps: Op[] = []
  const undo: Op[] = [{ op: 'putVariable', v }]
  for (const sid of p.sourceOrder) {
    const s = p.sources[sid]
    if (!s.variableValues.some((x) => x.variableId === id)) continue
    doOps.push({ op: 'putSource', s: { ...s, variableValues: s.variableValues.filter((x) => x.variableId !== id) } })
    undo.push({ op: 'putSource', s })
  }
  doOps.push({ op: 'delVariable', id })
  return { label: tr(`Delete variable ${v.name}`, `Eliminar variable ${v.name}`), do: doOps, undo }
}

/** Converts what is typed in the form to the variable's type (null = no value). Yes/no is read in both languages. */
export function parseVariableValue(type: Variable['type'], raw: string): VariableValue['value'] {
  const t = raw.trim()
  if (!t) return null
  if (type === 'Boolean') return /^(y|yes|s[ií]|true|verdadero|1|x)$/i.test(t)
  if (type === 'Integer') {
    const n = Number.parseInt(t, 10)
    return Number.isFinite(n) ? n : null
  }
  if (type === 'Float') {
    const n = Number(t.replace(',', '.'))
    return Number.isFinite(n) ? n : null
  }
  return t
}

export function cmdSetVariableValue(p: Project, sourceId: string, variableId: string, value: VariableValue['value']): Command | null {
  const s = p.sources[sourceId]
  const v = p.variables[variableId]
  if (!s || !v) return null
  const prev = s.variableValues.find((x) => x.variableId === variableId)?.value ?? null
  if (prev === value) return null
  const rest = s.variableValues.filter((x) => x.variableId !== variableId)
  const variableValues = value === null ? rest : [...rest, { variableId, value }]
  const shown = value === null ? tr('(empty)', '(vacío)') : typeof value === 'boolean' ? (value ? tr('yes', 'sí') : 'no') : String(value)
  return { label: tr(`Set ${v.name} = ${shown} for ${s.name}`, `Asignar ${v.name} = ${shown} a ${s.name}`), do: [{ op: 'putSource', s: { ...s, variableValues } }], undo: [{ op: 'putSource', s }] }
}

/**
 * Auto-code: codes many text fragments with one code at once (a single undo step).
 * If a quote with exactly that fragment already exists, the code is added to it instead of duplicating it;
 * if it already had the code, it is skipped. `newCode` creates the code in the same step.
 */
export function cmdAutoCode(
  p: Project,
  ctx: Ctx,
  spans: { sourceId: string; start: number; end: number }[],
  codeId: string,
  what: string,
  newCode?: Code,
): (Command & { created: number; added: number; skipped: number }) | null {
  const doOps: Op[] = newCode ? [{ op: 'putCode', code: newCode }] : []
  const undo: Op[] = []
  let created = 0
  let added = 0
  let skipped = 0
  const seen = new Set<string>()
  for (const h of spans) {
    const key = `${h.sourceId}:${h.start}:${h.end}`
    const text = p.sources[h.sourceId]?.text
    if (seen.has(key) || !text || h.end <= h.start) continue
    seen.add(key)
    const existing = p.sources[h.sourceId].selectionIds
      .map((id) => p.selections[id])
      .find((q) => q?.anchor.kind === 'text' && q.anchor.start === h.start && q.anchor.end === h.end)
    if (existing?.codingIds.some((c) => p.codings[c]?.codeId === codeId)) {
      skipped++
      continue
    }
    let selectionId = existing?.id
    if (!selectionId) {
      const q: Selection = {
        id: newId(),
        sourceId: h.sourceId,
        name: quotationName(text.slice(h.start, h.end)),
        anchor: { kind: 'text', start: h.start, end: h.end },
        codingIds: [],
        noteIds: [],
        createdBy: ctx.userId,
        created: now(),
        check: 'ok',
      }
      doOps.push({ op: 'putQuotation', q })
      undo.push({ op: 'delQuotation', id: q.id })
      selectionId = q.id
      created++
    } else added++
    const c: Coding = { id: newId(), codeId, selectionId, createdBy: ctx.userId, created: now() }
    doOps.push({ op: 'putCoding', c })
    undo.unshift({ op: 'delCoding', id: c.id })
  }
  if (!created && !added) return null
  if (newCode) undo.push({ op: 'delCode', id: newCode.id })
  const name = newCode?.name ?? p.codes[codeId]?.name ?? '?'
  const n = created + added
  const count = n.toLocaleString(locale)
  const label = tr(
    `Auto-code “${what}” with ${name} (${count} ${n === 1 ? 'quote' : 'quotes'})`,
    `Autocodificar «${what}» con ${name} (${count} ${n === 1 ? 'cita' : 'citas'})`,
  )
  return { label, do: doOps, undo, created, added, skipped }
}
