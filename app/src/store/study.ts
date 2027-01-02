// The research question, the findings and the parts of the chapter. Each one is an ordinary memo (so it is saved,
// undone, merged and exported in REFI-QDA like any other, and other programs show its text and its linked quotes);
// what a memo cannot hold goes at the end of its description, as JSON after MARK.
//
// - study:       one per project. Its versions are the research question; its text, what was believed before reading.
// - subquestion: name = the smaller question.
// - finding:     name = what it claims, text = how it is explained, targets = its phrases (for or against).
// - section:     a part of the chapter the person writes; role 'method' is "How I did the analysis".

import { tr } from '../i18n.ts'
import type { Note, Project, Source } from '../qdpx/model.ts'
import { cmdCreateMemo, cmdDeleteMemo, combine, relink, type Ctx } from './commands.ts'
import { PROJECT, type Command, type Op } from './ops.ts'

const MARK = 'qualithread:'

export interface Version {
  text: string
  at: string
  why?: string
}
/** A phrase placed in the written text, after that many paragraphs. */
export interface Placed {
  q: string
  after: number
}
export type DocRole = 'interview' | 'other'

export interface StudyData {
  kind: 'study'
  versions: Version[]
  /** when the prior belief was written down (its text is the memo's); it does not change afterwards */
  beliefAt?: string
  /** parts of the chapter in order: ids of findings and sections, and METHOD */
  order: string[]
  /** documents the person moved to the interviews or out of them */
  roles: Record<string, DocRole>
}
export interface SubquestionData {
  kind: 'subquestion'
}
export interface FindingData {
  kind: 'finding'
  questionId?: string
  /** linked phrases that do not fit; the other linked ones support it */
  against: string[]
  versions: Version[]
  placed: Placed[]
  /** phrase → why it stays out of the text */
  reasons: Record<string, string>
  reviewed?: boolean
}
export interface SectionData {
  kind: 'section'
  role?: 'method'
}
export type StudyNoteData = StudyData | SubquestionData | FindingData | SectionData
type Of<K extends StudyNoteData['kind']> = Extract<StudyNoteData, { kind: K }>

/** The method section in `order`, whether or not it has been written yet. */
export const METHOD = 'method'

// ───────────────────────── reading (files come from outside: nothing is taken for granted) ─────────────────────────

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const optional = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined)
const record = (v: unknown): [string, string][] => (isObject(v) ? Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string') : [])
const versions = (v: unknown): Version[] =>
  (Array.isArray(v) ? v : []).filter(isObject).flatMap((x) => (typeof x.text === 'string' && typeof x.at === 'string' ? [{ text: x.text, at: x.at, ...(optional(x.why) ? { why: optional(x.why) } : {}) }] : []))

function read(raw: unknown): StudyNoteData | undefined {
  if (!isObject(raw)) return undefined
  switch (raw.kind) {
    case 'study':
      return {
        kind: 'study',
        versions: versions(raw.versions),
        beliefAt: optional(raw.beliefAt),
        order: strings(raw.order),
        roles: Object.fromEntries(record(raw.roles).filter((e): e is [string, DocRole] => e[1] === 'interview' || e[1] === 'other')),
      }
    case 'subquestion':
      return { kind: 'subquestion' }
    case 'finding':
      return {
        kind: 'finding',
        questionId: optional(raw.questionId),
        against: strings(raw.against),
        versions: versions(raw.versions),
        placed: (Array.isArray(raw.placed) ? raw.placed : []).filter(isObject).flatMap((x) => (typeof x.q === 'string' && Number.isInteger(x.after) ? [{ q: x.q, after: Math.max(0, x.after as number) }] : [])),
        reasons: Object.fromEntries(record(raw.reasons)),
        reviewed: raw.reviewed === true || undefined,
      }
    case 'section':
      return { kind: 'section', role: raw.role === 'method' ? 'method' : undefined }
  }
  return undefined
}

const parsed = new WeakMap<Note, StudyNoteData | null>()

/** What a memo is in the study, or undefined if it is an ordinary memo. */
export function studyData(n: Note | undefined): StudyNoteData | undefined {
  if (!n?.description) return undefined
  let d = parsed.get(n)
  if (d === undefined) {
    d = null
    const at = n.description.lastIndexOf(`\n${MARK}{`)
    if (at >= 0) {
      try {
        d = read(JSON.parse(n.description.slice(at + 1 + MARK.length))) ?? null
      } catch {
        // Cut or edited by another program: it stays as an ordinary memo.
      }
    }
    parsed.set(n, d)
  }
  return d ?? undefined
}

const DESCRIBE: Record<StudyNoteData['kind'], string> = {
  study: tr('Research question (Qualithread)', 'Pregunta de investigación (Qualithread)'),
  subquestion: tr('Smaller question (Qualithread)', 'Pregunta más chica (Qualithread)'),
  finding: tr('Finding (Qualithread)', 'Hallazgo (Qualithread)'),
  section: tr('Part of the chapter (Qualithread)', 'Parte del capítulo (Qualithread)'),
}
const describe = (d: StudyNoteData) => `${DESCRIBE[d.kind]}\n${MARK}${JSON.stringify(d)}`

/** The same memo with other study data (the example project writes its dates this way). */
export const withStudyData = (note: Note, data: StudyNoteData): Note => ({ ...note, description: describe(data) })

/** Memos written by hand: without the question, the findings and the parts of the chapter. */
export function plainNotes(p: Project): Note[] {
  return Object.values(p.notes).filter((n) => !studyData(n))
}

export interface Item<K extends StudyNoteData['kind']> {
  note: Note
  data: Of<K>
}
function items<K extends StudyNoteData['kind']>(p: Project, kind: K): Item<K>[] {
  let all = byProject.get(p)
  if (!all) {
    all = Object.values(p.notes).flatMap((note) => {
      const data = studyData(note)
      return data ? [{ note, data } as Item<StudyNoteData['kind']>] : []
    })
    // By date, and not as they are stored: one that comes back with undo is stored last.
    all.sort((a, b) => ((a.note.created ?? '') < (b.note.created ?? '') ? -1 : (a.note.created ?? '') > (b.note.created ?? '') ? 1 : 0))
    byProject.set(p, all)
  }
  return all.filter((x) => x.data.kind === kind) as unknown as Item<K>[]
}
/** A project does not change: each edit makes a new one. */
const byProject = new WeakMap<Project, Item<StudyNoteData['kind']>[]>()

export const studyOf = (p: Project): Item<'study'> | undefined => items(p, 'study')[0]
export const questionOf = (p: Project): string => studyOf(p)?.data.versions.at(-1)?.text ?? ''
export const beliefOf = (p: Project): { text: string; at: string } | undefined => {
  const s = studyOf(p)
  return s?.data.beliefAt ? { text: s.note.text, at: s.data.beliefAt } : undefined
}
export const subquestionsOf = (p: Project): Item<'subquestion'>[] => items(p, 'subquestion')

export interface Finding {
  id: string
  claim: string
  explanation: string
  questionId?: string
  /** phrases that support it and that do not fit, in the order they were added */
  support: string[]
  against: string[]
  versions: Version[]
  placed: Placed[]
  reasons: Record<string, string>
  reviewed: boolean
}

function toFinding(p: Project, { note, data }: Item<'finding'>): Finding {
  const linked = note.targetIds.filter((id) => Object.hasOwn(p.selections, id))
  const contrary = new Set(data.against)
  return {
    id: note.id,
    claim: note.name,
    explanation: note.text,
    questionId: data.questionId && studyData(p.notes[data.questionId])?.kind === 'subquestion' ? data.questionId : undefined,
    support: linked.filter((id) => !contrary.has(id)),
    against: linked.filter((id) => contrary.has(id)),
    versions: data.versions,
    placed: data.placed.filter((x) => linked.includes(x.q)),
    reasons: data.reasons,
    reviewed: !!data.reviewed,
  }
}

export function findingOf(p: Project, id: string | undefined): Finding | undefined {
  const note = id ? p.notes[id] : undefined
  const data = studyData(note)
  return note && data?.kind === 'finding' ? toFinding(p, { note, data }) : undefined
}

export type Part = { id: string; kind: 'method'; note?: Note } | { id: string; kind: 'section'; note: Note } | { id: string; kind: 'finding'; finding: Finding }

/** The parts of the chapter in order; what is not in the saved order goes at the end (the method, first). */
export function chapterOf(p: Project): Part[] {
  const parts = new Map<string, Part>()
  const sections = items(p, 'section')
  const method = sections.find((s) => s.data.role)?.note
  parts.set(METHOD, { id: METHOD, kind: 'method', note: method })
  for (const f of items(p, 'finding')) parts.set(f.note.id, { id: f.note.id, kind: 'finding', finding: toFinding(p, f) })
  // A second “How I did the analysis” (from another coder) is one more part: nothing written stays hidden.
  for (const { note } of sections) if (note !== method) parts.set(note.id, { id: note.id, kind: 'section', note })
  const saved = [...new Set(studyOf(p)?.data.order ?? [])].filter((id) => parts.has(id))
  const rest = [...parts.keys()].filter((id) => !saved.includes(id))
  return [...rest.filter((id) => id === METHOD), ...saved, ...rest.filter((id) => id !== METHOD)].map((id) => parts.get(id)!)
}

/** Findings in the order of the chapter. */
export const findingsOf = (p: Project): Finding[] => chapterOf(p).flatMap((x) => (x.kind === 'finding' ? [x.finding] : []))

/** Phrases that do not fit, are not in the text and have no reason written down. */
export const pendingAgainst = (f: Finding): string[] => f.against.filter((id) => !f.reasons[id]?.trim() && !f.placed.some((x) => x.q === id))

export type FindingStatus = 'unexplained' | 'against' | 'review' | 'done'
export function statusOf(f: Finding): FindingStatus {
  if (!f.explanation.trim()) return 'unexplained'
  if (f.reviewed) return 'done'
  return pendingAgainst(f).length ? 'against' : 'review'
}

// ───────────────────────── commands ─────────────────────────

const now = () => new Date().toISOString()
/** Changes this close to the last version are still the same version being written. */
const SAME_VERSION_MS = 10 * 60 * 1000

function nextVersions(list: Version[], text: string, why?: string): Version[] {
  const last = list.at(-1)
  if (last && !why && Date.now() - Date.parse(last.at) < SAME_VERSION_MS) return [...list.slice(0, -1), { ...last, text }]
  return [...list, { text, at: now(), ...(why ? { why } : {}) }]
}

function create(ctx: Ctx, label: string, name: string, text: string, data: StudyNoteData, links: string[] = []): Command & { noteId: string } {
  const { noteId, do: [first] } = cmdCreateMemo(ctx, name)
  const note = (first as Extract<Op, { op: 'putNote' }>).note
  return {
    label,
    noteId,
    do: [{ op: 'putNote', note: { ...note, text, description: describe(data) } }, ...links.map((t): Op => ({ op: 'putMemoLink', noteId, targetId: t }))],
    undo: [...links.map((t): Op => ({ op: 'delMemoLink', noteId, targetId: t })), { op: 'delNote', id: noteId }],
  }
}

function change(note: Note, label: string, patch: { name?: string; text?: string; data?: StudyNoteData }): Command | null {
  const next: Note = { ...note, name: patch.name ?? note.name, text: patch.text ?? note.text, description: patch.data ? describe(patch.data) : note.description }
  if (next.name === note.name && next.text === note.text && next.description === note.description) return null
  return { label, do: [{ op: 'putNote', note: next }], undo: [{ op: 'putNote', note }] }
}

const STUDY_NAME = tr('Research question', 'Pregunta de investigación')
const emptyStudy = (): StudyData => ({ kind: 'study', versions: [], order: [], roles: {} })

/** Changes the study memo, creating it if the project has none (e.g. it was imported). */
function onStudy(p: Project, ctx: Ctx, label: string, make: (d: StudyData) => { data: StudyData; text?: string; name?: string }): Command | null {
  const s = studyOf(p)
  const { data, text, name } = make(s?.data ?? emptyStudy())
  if (s) return change(s.note, label, { data, text, name })
  return create(ctx, label, name ?? STUDY_NAME, text ?? '', data, [PROJECT])
}

/** The question as it is now; the previous ones are kept, with the reason for the change. */
export function cmdSetQuestion(p: Project, ctx: Ctx, text: string, why?: string): Command | null {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean || clean === questionOf(p)) return null
  return onStudy(p, ctx, tr(`Research question: ${clean}`, `Pregunta de investigación: ${clean}`), (d) => ({ data: { ...d, versions: nextVersions(d.versions, clean, why?.trim() || undefined) }, name: clean }))
}

/** What was believed before reading. It is written once: it is there to be compared at the end. */
export function cmdSetBelief(p: Project, ctx: Ctx, text: string): Command | null {
  if (!text.trim() || beliefOf(p)) return null
  return onStudy(p, ctx, tr('Write down what I believe before reading', 'Anotar lo que creo antes de leer'), (d) => ({ data: { ...d, beliefAt: now() }, text: text.trim() }))
}

/** First question and belief of a new project, as a single change. */
export function cmdStartStudy(ctx: Ctx, question: string, belief: string): Command | null {
  const text = question.replace(/\s+/g, ' ').trim()
  if (!text && !belief.trim()) return null
  const data: StudyData = { ...emptyStudy(), versions: text ? [{ text, at: now() }] : [], beliefAt: belief.trim() ? now() : undefined }
  return create(ctx, tr(`Research question: ${text || '—'}`, `Pregunta de investigación: ${text || '—'}`), text || STUDY_NAME, belief.trim(), data, [PROJECT])
}

export function cmdSetDocRole(p: Project, ctx: Ctx, sourceId: string, role: DocRole): Command | null {
  const name = p.sources[sourceId]?.name ?? ''
  return onStudy(p, ctx, role === 'interview' ? tr(`${name} is an interview`, `${name} es una entrevista`) : tr(`${name} is not an interview`, `${name} no es una entrevista`), (d) => ({
    data: { ...d, roles: { ...d.roles, [sourceId]: role } },
  }))
}

export function cmdSetOrder(p: Project, ctx: Ctx, order: string[]): Command | null {
  return onStudy(p, ctx, tr('Reorder the chapter', 'Ordenar el capítulo'), (d) => ({ data: { ...d, order } }))
}

export function cmdAddSubquestion(ctx: Ctx, text: string): (Command & { noteId: string }) | null {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean ? create(ctx, tr(`Smaller question: ${clean}`, `Pregunta más chica: ${clean}`), clean, '', { kind: 'subquestion' }) : null
}

export function cmdCreateFinding(ctx: Ctx, claim: string, opts: { questionId?: string; support?: string[]; against?: string[] } = {}): (Command & { noteId: string }) | null {
  const clean = claim.replace(/\s+/g, ' ').trim()
  if (!clean) return null
  const against = opts.against ?? []
  const data: FindingData = { kind: 'finding', questionId: opts.questionId, against, versions: [{ text: clean, at: now() }], placed: [], reasons: {} }
  return create(ctx, tr(`New finding: ${clean}`, `Nuevo hallazgo: ${clean}`), clean, '', data, [...new Set([...(opts.support ?? []), ...against])])
}

export interface FindingPatch {
  claim?: string
  explanation?: string
  questionId?: string | null
  placed?: Placed[]
  reasons?: Record<string, string>
  reviewed?: boolean
}

export function cmdUpdateFinding(p: Project, id: string, patch: FindingPatch): Command | null {
  const note = p.notes[id]
  const d = studyData(note)
  if (d?.kind !== 'finding') return null
  const claim = patch.claim?.replace(/\s+/g, ' ').trim() || note.name
  const data: FindingData = {
    ...d,
    questionId: patch.questionId === undefined ? d.questionId : (patch.questionId ?? undefined),
    placed: patch.placed ?? d.placed,
    reasons: patch.reasons ? Object.fromEntries(Object.entries(patch.reasons).filter(([, v]) => v.trim())) : d.reasons,
    reviewed: (patch.reviewed ?? d.reviewed) || undefined,
    versions: claim === note.name ? d.versions : nextVersions(d.versions, claim),
  }
  return change(note, tr(`Edit finding: ${claim}`, `Editar hallazgo: ${claim}`), { name: claim, text: patch.explanation, data })
}

export type Stance = 'support' | 'against'

/** Links phrases to a finding as support or as what does not fit, or takes them out (null). */
export function cmdSetStance(p: Project, id: string, quoteIds: string[], stance: Stance | null): Command | null {
  const note = p.notes[id]
  const d = studyData(note)
  const ids = [...new Set(quoteIds)].filter((q) => p.selections[q])
  if (d?.kind !== 'finding' || !ids.length) return null
  const others = (q: string) => !ids.includes(q)
  const against = stance === 'against' ? [...d.against.filter(others), ...ids] : d.against.filter(others)
  const out = stance === null
  const data: FindingData = {
    ...d,
    against,
    placed: out ? d.placed.filter((x) => others(x.q)) : d.placed,
    reasons: stance === 'against' ? d.reasons : Object.fromEntries(Object.entries(d.reasons).filter(([q]) => others(q))),
    // A finding marked as reviewed has to be looked at again when its phrases change.
    reviewed: undefined,
  }
  const links = ids.filter((q) => note.targetIds.includes(q) === out).map((q) => ({ noteId: id, targetId: q }))
  const edit = change(note, '', { data })
  if (!links.length && !edit) return null
  const label = out
    ? tr(`Take a phrase out of: ${note.name}`, `Sacar una frase de: ${note.name}`)
    : stance === 'against'
      ? tr(`Does not fit: ${note.name}`, `No calza: ${note.name}`)
      : tr(`Supports: ${note.name}`, `Lo sostiene: ${note.name}`)
  return {
    label,
    do: [...(edit?.do ?? []), ...links.map((l): Op => ({ op: out ? 'delMemoLink' : 'putMemoLink', ...l }))],
    undo: [...[...links].reverse().flatMap((l): Op[] => (out ? relink(note, l.targetId) : [{ op: 'delMemoLink', ...l }])), ...(edit?.undo ?? [])],
  }
}

/** Saves the text of a part of the chapter; the method memo is created the first time it is edited. */
export function cmdWriteSection(p: Project, ctx: Ctx, id: string, patch: { title?: string; text: string }): Command | null {
  const part = chapterOf(p).find((x) => x.id === id)
  if (!part || part.kind === 'finding') return null
  const title = patch.title?.replace(/\s+/g, ' ').trim() || undefined
  if (part.note) return change(part.note, tr(`Write: ${title ?? part.note.name}`, `Escribir: ${title ?? part.note.name}`), { name: title, text: patch.text })
  const name = title ?? methodTitle()
  return create(ctx, tr(`Write: ${name}`, `Escribir: ${name}`), name, patch.text, { kind: 'section', role: 'method' })
}
export const methodTitle = () => tr('How I did the analysis', 'Cómo hice el análisis')

export function cmdAddSection(ctx: Ctx, title: string): (Command & { noteId: string }) | null {
  const clean = title.replace(/\s+/g, ' ').trim()
  return clean ? create(ctx, tr(`New part: ${clean}`, `Nueva parte: ${clean}`), clean, '', { kind: 'section' }) : null
}

export function cmdRenameStudyNote(p: Project, id: string, name: string): Command | null {
  const clean = name.replace(/\s+/g, ' ').trim()
  return clean && p.notes[id] ? change(p.notes[id], tr(`Rename to: ${clean}`, `Cambiar a: ${clean}`), { name: clean }) : null
}

/** Deletes a finding, a smaller question or a part of the chapter. The phrases stay marked. */
export function cmdDeleteStudyNote(p: Project, id: string): Command | null {
  const note = p.notes[id]
  const d = studyData(note)
  if (!d || d.kind === 'study') return null
  const label = d.kind === 'finding' ? tr(`Delete finding: ${note.name}`, `Borrar hallazgo: ${note.name}`) : tr(`Delete: ${note.name}`, `Borrar: ${note.name}`)
  return combine(label, [cmdDeleteMemo(p, id)])
}

// ───────────────────────── when the project changes as a whole ─────────────────────────

/** The same memo with the ids it mentions replaced (another coder's work arrives with other ids). */
export function remapStudyNote(note: Note, map: (id: string) => string | undefined): Note {
  const d = studyData(note)
  const ids = (list: string[]) => list.map(map).filter((x): x is string => !!x)
  const keys = <T>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (map(k) ? [[map(k)!, v]] : [])))
  if (d?.kind === 'study') return { ...note, description: describe({ ...d, order: d.order.flatMap((x) => (x === METHOD ? [x] : ids([x]))), roles: keys(d.roles) }) }
  const text = note.text.replace(/\{\{before:([^{}]+)\}\}/g, (all, id: string) => (map(id) ? `{{before:${map(id)}}}` : all))
  if (d?.kind === 'section') return { ...note, text }
  if (d?.kind !== 'finding') return note
  const placed = d.placed.flatMap((x) => (map(x.q) ? [{ ...x, q: map(x.q)! }] : []))
  return { ...note, text, description: describe({ ...d, questionId: d.questionId && map(d.questionId), against: ids(d.against), placed, reasons: keys(d.reasons) }) }
}

/** Another project's question, as an ordinary memo: each project has only one. */
export function studyAsPlainNote(note: Note): Note {
  const d = studyData(note)
  if (d?.kind !== 'study') return note
  const lines = [...d.versions.map((v) => `${v.text} (${v.at.slice(0, 10)})${v.why ? ` — ${v.why}` : ''}`), ...(note.text ? [tr(`Before reading: ${note.text}`, `Antes de leer: ${note.text}`)] : [])]
  return { ...note, name: tr('Question of the other project', 'Pregunta del otro proyecto'), text: lines.join('\n'), description: undefined }
}

/** A second “How I did the analysis” comes in as one more part of the chapter. */
export const methodAsSection = (note: Note): Note => {
  const d = studyData(note)
  return d?.kind === 'section' && d.role ? withStudyData(note, { kind: 'section' }) : note
}

/** Adds to a finding of both the phrases that only the other copy has; `differs` when the same phrase was used the other way. */
export function joinFinding(mine: Note, theirs: Note, map: (id: string) => string | undefined): { note: Note; add: string[]; differs: boolean } {
  const a = studyData(mine)
  const b = studyData(theirs)
  if (a?.kind !== 'finding' || b?.kind !== 'finding') return { note: mine, add: [], differs: false }
  const contrary = new Set(b.against.map(map))
  const linked = theirs.targetIds.map(map).filter((x): x is string => !!x)
  const add = linked.filter((x) => !mine.targetIds.includes(x))
  const against = add.filter((x) => contrary.has(x))
  const differs = linked.some((x) => mine.targetIds.includes(x) && contrary.has(x) !== a.against.includes(x))
  const note = add.length ? withStudyData(mine, { ...a, against: [...new Set([...a.against, ...against])], reviewed: undefined }) : mine
  return { note, add, differs }
}

/** Applies `swap` to what the person wrote inside the data (to replace names by pseudonyms) without breaking the JSON. */
export function swapStudyTexts(description: string | undefined, swap: (s: string) => string): string | undefined {
  const d = studyData({ id: '', name: '', text: '', description, targetIds: [] })
  if (!d) return description === undefined ? undefined : swap(description)
  const vs = (list: Version[]) => list.map((v) => ({ ...v, text: swap(v.text), ...(v.why ? { why: swap(v.why) } : {}) }))
  if (d.kind === 'study') return describe({ ...d, versions: vs(d.versions) })
  if (d.kind === 'finding') return describe({ ...d, versions: vs(d.versions), reasons: Object.fromEntries(Object.entries(d.reasons).map(([k, v]) => [k, swap(v)])) })
  return description
}

// ───────────────────────── interviews and people ─────────────────────────

/** “Interview 03 — Rosa, rural primary.docx” → “Rosa, rural primary”. */
export function docLabel(s: Pick<Source, 'name'>): string {
  const bare = s.name.replace(/\.(docx?|odt|rtf|txt|md|pdf|mp3|m4a|wav|ogg|mp4|mov|webm|jpe?g|png|gif|webp)$/i, '').trim()
  // “Interview 3 - Rosa”, “Entrevista_3_Rosa”, “Interview: Rosa”; but not “Entrevista_1” or “Entrevista_con_una_madre”.
  const rest = /^(?:entrevista|interview)[\s_]*(?:(?:n[º°.]?\s*)?\d+\s*[-–—:_.\s]+|\s*[-–—:]+)\s*(.*\p{L}.*)$/iu.exec(bare)?.[1]
  return rest?.trim() || bare || s.name
}

/** Speaker labels that ask (“P:”, “Interviewer:”): more than half of their turns are questions. */
const asking = new WeakMap<Source, Set<string>>()
const TURN = /^\s*([\p{L}][\p{L}\d .]{0,24}?)\s*:\s/u
export function askingSpeakers(s: Source, text = s.text ?? s.transcripts[0]?.text ?? ''): Set<string> {
  let out = asking.get(s)
  if (!out) {
    const turns = new Map<string, [number, number]>()
    for (const line of text.split('\n')) {
      const who = TURN.exec(line)?.[1]
      if (!who) continue
      const t = turns.get(who) ?? [0, 0]
      turns.set(who, [t[0] + 1, t[1] + (/\?\s*$/.test(line) ? 1 : 0)])
    }
    const many = [...turns].filter(([, [n]]) => n >= 2)
    out = new Set(many.length > 1 ? many.filter(([, [n, q]]) => q / n > 0.5).map(([who]) => who) : [])
    asking.set(s, out)
  }
  return out
}
export const isQuestionLine = (s: Source, line: string): boolean => askingSpeakers(s).has(TURN.exec(line)?.[1] ?? '')

export function isInterview(p: Project, s: Source): boolean {
  const role = studyOf(p)?.data.roles[s.id]
  if (role) return role === 'interview'
  if (s.kind === 'picture') return false
  return s.kind !== 'pdf' || askingSpeakers(s).size > 0
}

const split = new WeakMap<Project, { interviews: Source[]; others: Source[] }>()
export function splitSources(p: Project): { interviews: Source[]; others: Source[] } {
  const known = split.get(p)
  if (known) return known
  const all = p.sourceOrder.map((id) => p.sources[id]).filter(Boolean)
  const out = { interviews: all.filter((s) => isInterview(p, s)), others: all.filter((s) => !isInterview(p, s)) }
  split.set(p, out)
  return out
}

/** Short name of each interviewee (“Rosa”), or the whole label if two of them share it. */
export function peopleOf(p: Project): Map<string, string> {
  const labels = p.sourceOrder.map((id) => p.sources[id]).filter(Boolean).map((s) => [s.id, docLabel(s)] as const)
  const short = (l: string) => l.split(/,\s/)[0].trim()
  const count = new Map<string, number>()
  for (const [, l] of labels) count.set(short(l), (count.get(short(l)) ?? 0) + 1)
  return new Map(labels.map(([id, l]) => [id, count.get(short(l)) === 1 ? short(l) : l]))
}
