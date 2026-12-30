// Analysis queries on the project in memory: pure functions, no interface, so that the Analysis tab and the
// reports (Word, Excel) use exactly the same numbers.

import { locale, tr } from '../i18n.ts'
import { inReadingOrder } from '../qdpx/anchors.ts'
import type { Anchor, Code, Project, Selection, VariableValue } from '../qdpx/model.ts'

// ───────────────────────── utilities ─────────────────────────

/** Lowercase, without accents and with straight apostrophes, to search no matter how it was written. */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replaceAll('’', "'")
}

export function formatValue(v: VariableValue['value'] | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? tr('Yes', 'Sí') : 'No'
  return String(v)
}

function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

/** Text of a quote: the passage of the document, or its name if it is a region or a segment. */
export function quoteText(p: Project, q: Selection): string {
  const src = p.sources[q.sourceId]
  const a = q.anchor
  if (a.kind === 'text' && src?.text) return src.text.slice(a.start, a.end)
  if (a.kind === 'transcript') {
    const t = src?.transcripts.find((x) => x.id === a.transcriptId)
    if (t?.text) return t.text.slice(a.start, a.end)
  }
  return q.name
}

/** Paragraph (from 1) where position `pos` starts: each line with text counts as a paragraph. */
export function paragraphAt(text: string, pos: number): number {
  let n = 0
  for (const m of text.matchAll(/[^\n]+/g)) {
    if (m.index > pos) break
    if (m[0].trim()) n++
  }
  return Math.max(1, n)
}

/** Where the quote is within the document, in words: "paragraph 12", "page 3", "1:05 – 1:20". `text`: the document's. */
export function quoteWhere(a: Anchor, text?: string): string {
  switch (a.kind) {
    case 'text':
      if (text === undefined) return tr('text not available', 'texto no disponible')
      return tr(`paragraph ${paragraphAt(text, a.start)}`, `párrafo ${paragraphAt(text, a.start)}`)
    case 'pdf':
      return tr(`page ${a.page + 1}`, `página ${a.page + 1}`)
    case 'picture':
      return tr('image region', 'región de la imagen')
    case 'av':
      return `${formatMs(a.beginMs)} – ${formatMs(a.endMs)}`
    case 'transcript':
      return a.beginMs !== undefined ? tr(`transcript, ${formatMs(a.beginMs)}`, `transcripción, ${formatMs(a.beginMs)}`) : tr('transcript', 'transcripción')
    case 'whole':
      return tr('whole document', 'documento completo')
  }
}

/** Full path of a code: "Emotions › Negative › Fear". */
export function fullPath(p: Project, code: Code): string {
  const parts = [code.name]
  let c = code.parentId ? p.codes[code.parentId] : undefined
  while (c && parts.length < 8) {
    parts.unshift(c.name)
    c = c.parentId ? p.codes[c.parentId] : undefined
  }
  return parts.join(' › ')
}

/** Codes in tree order (parents before children, siblings by name), with their depth. */
export function codeTree(p: Project): { code: Code; depth: number }[] {
  const out: { code: Code; depth: number }[] = []
  const byName = (ids: string[]) => ids.filter((id) => p.codes[id]).sort((a, b) => p.codes[a].name.localeCompare(p.codes[b].name, locale))
  const walk = (id: string, depth: number) => {
    out.push({ code: p.codes[id], depth })
    byName(p.codes[id].childIds).forEach((c) => walk(c, depth + 1))
  }
  byName(p.rootCodeIds).forEach((id) => walk(id, 0))
  return out
}

/** A code and its descendants. */
function withDescendants(p: Project, id: string): string[] {
  const out: string[] = []
  const walk = (x: string) => {
    if (!p.codes[x] || out.includes(x)) return
    out.push(x)
    p.codes[x].childIds.forEach(walk)
  }
  walk(id)
  return out
}

/** Ids of the codes applied to a quote (without repeats). */
export function codeIdsOf(p: Project, q: Selection): string[] {
  return [...new Set(q.codingIds.map((id) => p.codings[id]?.codeId).filter((x): x is string => !!x && !!p.codes[x]))]
}

/**
 * Who created or coded a quote (user ids; '' = no author). A coding without an author belongs to whoever created
 * the quote. First the quote's author, then the authors of its codings.
 */
export function authorsOf(p: Project, q: Selection): string[] {
  const out = new Set<string>([q.createdBy ?? ''])
  for (const id of q.codingIds) {
    const c = p.codings[id]
    if (c && p.codes[c.codeId]) out.add(c.createdBy ?? q.createdBy ?? '')
  }
  return [...out]
}

/** "Real" quotes: those that mark a passage (not the coding of the whole document). */
function isFragment(q: Selection): boolean {
  return q.anchor.kind !== 'whole'
}

// ───────────────────────── quote filter ─────────────────────────

export interface QuoteFilter {
  /** Chosen codes. Empty = any quote, with or without a code. */
  codeIds?: string[]
  /** 'any': with any of the codes; 'all': with all of them */
  codeMode?: 'any' | 'all'
  /** Also count the quotes of the subcodes of each chosen code. */
  includeChildren?: boolean
  /** Only quotes without any code. */
  uncoded?: boolean
  sourceIds?: string[]
  /** Document groups: the quote must be in a document of one of them. */
  setIds?: string[]
  /** Value of a document variable (compared as text). */
  variable?: { variableId: string; value: string }
  /** Text to search for in the quote, its comment or the names of its codes. */
  text?: string
  /** Negation: the quote must not have any of these codes (with their subcodes if `includeChildren`). */
  excludeCodeIds?: string[]
  /**
   * Proximity: the quote must have this relation with some other quote in the same document (and the same
   * medium) coded with any of these codes (with their subcodes if `includeChildren`). Without codes, it does
   * not filter. See `relates` for what each relation means for each type of quote.
   */
  near?: NearFilter
  /** Only quotes this person created or coded (user id; '' = those without an author). */
  authorId?: string
}

/** Relations between two quotes, as in the proximity operators of CAQDAS programs. */
export type Relation = 'superpone' | 'dentro' | 'contiene' | 'cerca' | 'antes' | 'despues'

export interface NearFilter {
  codeIds: string[]
  relation: Relation
  /** "near" in text and transcripts: characters apart at most (500 by default). */
  distance?: number
  /** "near" in audio and video: milliseconds apart at most (30 s by default). */
  distanceMs?: number
}

export const NEAR_CHARS = 500
export const NEAR_MS = 30_000

/** Texts for each relation, for the interface (singular: "the quote … another"). */
export const RELATION_LABELS: Record<Relation, string> = {
  superpone: tr('overlaps', 'se superpone con'),
  dentro: tr('is inside', 'está dentro de'),
  contiene: tr('contains', 'contiene a'),
  cerca: tr('is near', 'está cerca de'),
  antes: tr('comes before', 'aparece antes de'),
  despues: tr('comes after', 'aparece después de'),
}

/** Interval [a0, a1) against [b0, b1): the six relations on a single dimension. */
function relatesSpan(a0: number, a1: number, b0: number, b1: number, r: Relation, distance: number): boolean {
  const inter = a0 < b1 && b0 < a1
  switch (r) {
    case 'superpone':
      return inter
    case 'dentro':
      return b0 <= a0 && a1 <= b1
    case 'contiene':
      return a0 <= b0 && b1 <= a1
    case 'cerca':
      // distance between the end of one and the start of the other (0 if they are adjacent)
      return !inter && Math.max(b0 - a1, a0 - b1) <= distance
    case 'antes':
      return a1 <= b0
    case 'despues':
      return a0 >= b1
  }
}

type Rect = { x1: number; y1: number; x2: number; y2: number }

/**
 * Rectangles (PDF or image regions). "Before" and "after" follow the reading order from top to bottom: before =
 * the region ends above where the other one starts. `yUp`: in PDF, y grows upwards (points from the bottom); in
 * images, downwards (pixels from the top).
 */
function relatesRect(a: Rect, b: Rect, r: Relation, yUp: boolean): boolean {
  // Normalized in case a rectangle comes with its corners swapped.
  const A = { x1: Math.min(a.x1, a.x2), x2: Math.max(a.x1, a.x2), y1: Math.min(a.y1, a.y2), y2: Math.max(a.y1, a.y2) }
  const B = { x1: Math.min(b.x1, b.x2), x2: Math.max(b.x1, b.x2), y1: Math.min(b.y1, b.y2), y2: Math.max(b.y1, b.y2) }
  const inter = A.x1 < B.x2 && B.x1 < A.x2 && A.y1 < B.y2 && B.y1 < A.y2
  const inside = (o: Rect, i: Rect) => o.x1 <= i.x1 && o.y1 <= i.y1 && i.x2 <= o.x2 && i.y2 <= o.y2
  switch (r) {
    case 'superpone':
      return inter
    case 'dentro':
      return inside(B, A)
    case 'contiene':
      return inside(A, B)
    case 'cerca':
      return !inter
    case 'antes':
      return yUp ? A.y1 >= B.y2 : A.y2 <= B.y1
    case 'despues':
      return yUp ? A.y2 <= B.y1 : A.y1 >= B.y2
  }
}

/**
 * Does quote `a` have relation `r` with quote `b`? Both must be from the same document (the caller checks that)
 * and the same medium; if not, they are never related. Meaning by type of quote:
 *
 * - **Text and transcript** (characters [start, end), in the same transcript): superpone = they intersect;
 *   dentro = `a` is contained in `b` (edges included); contiene = the other way around; cerca = they do not
 *   overlap and there are `distance` characters or fewer between the end of one and the start of the other;
 *   antes = `a` ends before `b` starts; despues = `a` starts after `b` ends.
 * - **Audio and video** (segment [beginMs, endMs)): the same in milliseconds; "cerca" uses `distanceMs`.
 * - **PDF** (page + rectangle): superpone / dentro / contiene = same page and the rectangles intersect /
 *   contain each other; cerca = they do not overlap and are on the same page or on adjacent pages; antes =
 *   earlier page, or the same page and the region ends above where `b` starts (reading order); despues = the
 *   other way around.
 * - **Image** (rectangle): like a single PDF page; cerca = any other region of the image that does not
 *   overlap; antes / despues = higher up / lower down.
 * - **Whole document**: never related (it does not mark a passage).
 */
export function relates(a: Anchor, b: Anchor, r: Relation, opts: { distance?: number; distanceMs?: number } = {}): boolean {
  const chars = opts.distance ?? NEAR_CHARS
  const ms = opts.distanceMs ?? NEAR_MS
  if (a.kind === 'text' && b.kind === 'text') return relatesSpan(a.start, a.end, b.start, b.end, r, chars)
  if (a.kind === 'transcript' && b.kind === 'transcript') return a.transcriptId === b.transcriptId && relatesSpan(a.start, a.end, b.start, b.end, r, chars)
  if (a.kind === 'av' && b.kind === 'av') return relatesSpan(a.beginMs, a.endMs, b.beginMs, b.endMs, r, ms)
  if (a.kind === 'picture' && b.kind === 'picture') return relatesRect(a, b, r, false)
  if (a.kind === 'pdf' && b.kind === 'pdf') {
    if (a.page === b.page) return relatesRect(a, b, r, true)
    if (r === 'cerca') return Math.abs(a.page - b.page) === 1
    if (r === 'antes') return a.page < b.page
    if (r === 'despues') return a.page > b.page
    return false
  }
  return false
}

/** Documents that match the document filters (list, groups and variable). */
export function filterSources(p: Project, f: Pick<QuoteFilter, 'sourceIds' | 'setIds' | 'variable'>): Set<string> {
  let ids = p.sourceOrder.filter((id) => p.sources[id])
  if (f.sourceIds?.length) ids = ids.filter((id) => f.sourceIds!.includes(id))
  if (f.setIds?.length) {
    const inSets = new Set(f.setIds.flatMap((g) => p.sets[g]?.sourceIds ?? []))
    ids = ids.filter((id) => inSets.has(id))
  }
  if (f.variable) {
    const { variableId, value } = f.variable
    ids = ids.filter((id) => formatValue(p.sources[id].variableValues.find((v) => v.variableId === variableId)?.value) === value)
  }
  return new Set(ids)
}

/**
 * Removes from the filter what no longer exists in the project (a code, document, group, variable or person that
 * was deleted or merged). Without this the filter stayed active without showing in the controls and gave 0
 * quotes. Returns the same object if there is nothing to remove.
 */
export function pruneFilter(p: Project, f: QuoteFilter): QuoteFilter {
  const keep = (ids: string[] | undefined, has: (id: string) => boolean) => (ids && ids.some((id) => !has(id)) ? ids.filter(has) : ids)
  const isCode = (id: string) => !!p.codes[id]
  const codeIds = keep(f.codeIds, isCode)
  const excludeCodeIds = keep(f.excludeCodeIds, isCode)
  const nearCodes = keep(f.near?.codeIds, isCode)
  const sourceIds = keep(f.sourceIds, (id) => !!p.sources[id])
  const setIds = keep(f.setIds, (id) => !!p.sets[id])
  const variable = f.variable && !p.variables[f.variable.variableId] ? undefined : f.variable
  // '' is "no author" and is always valid; an id only if the person is still in the project.
  const authorId = f.authorId && !p.users[f.authorId] ? undefined : f.authorId
  if (
    codeIds === f.codeIds &&
    excludeCodeIds === f.excludeCodeIds &&
    nearCodes === f.near?.codeIds &&
    sourceIds === f.sourceIds &&
    setIds === f.setIds &&
    variable === f.variable &&
    authorId === f.authorId
  )
    return f
  return {
    ...f,
    codeIds,
    excludeCodeIds,
    near: f.near && nearCodes !== f.near.codeIds ? { ...f.near, codeIds: nearCodes! } : f.near,
    sourceIds,
    setIds,
    variable,
    authorId,
  }
}

const inDocument = (p: Project, sourceId: string): Selection[] => p.sources[sourceId].selectionIds.map((id) => p.selections[id]).filter((q) => !!q)

/**
 * What is searched in each quote, already normalized. It is kept next to the quote and normalized again only if it
 * changed (its text, its comment or the name of a code): typing in the search box does not normalize 7,000 quotes per key.
 */
const folded = new WeakMap<Selection, { raw: string; folded: string }>()
function foldedOnce(q: Selection, raw: string): string {
  const hit = folded.get(q)
  if (hit?.raw === raw) return hit.folded
  const f = fold(raw)
  folded.set(q, { raw, folded: f })
  return f
}

export function filterQuotes(p: Project, f: QuoteFilter): Selection[] {
  const sources = filterSources(p, f)
  // Each chosen code counts with its subcodes if that was asked for.
  const groups = (f.codeIds ?? []).filter((id) => p.codes[id]).map((id) => new Set(f.includeChildren ? withDescendants(p, id) : [id]))
  const needle = f.text?.trim() ? fold(f.text.trim()) : ''
  const expand = (ids: string[] | undefined) => new Set((ids ?? []).filter((id) => p.codes[id]).flatMap((id) => (f.includeChildren ? withDescendants(p, id) : [id])))
  const excluded = expand(f.excludeCodeIds)
  const nearCodes = expand(f.near?.codeIds)
  const out: Selection[] = []
  for (const sid of p.sourceOrder) {
    if (!sources.has(sid)) continue
    // Quotes in the document with any of the relation's codes (the "others").
    const others = nearCodes.size
      ? inDocument(p, sid).filter((o) => isFragment(o) && codeIdsOf(p, o).some((c) => nearCodes.has(c)))
      : []
    for (const q of inReadingOrder(inDocument(p, sid))) {
      if (!isFragment(q)) continue
      const codes = codeIdsOf(p, q)
      if (f.uncoded && codes.length) continue
      if (groups.length) {
        const hit = (g: Set<string>) => codes.some((c) => g.has(c))
        if (f.codeMode === 'all' ? !groups.every(hit) : !groups.some(hit)) continue
      }
      if (excluded.size && codes.some((c) => excluded.has(c))) continue
      if (f.authorId !== undefined && !authorsOf(p, q).includes(f.authorId)) continue
      if (f.near && nearCodes.size) {
        const { relation, distance, distanceMs } = f.near
        // A quote is never related to itself.
        if (!others.some((o) => o !== q && relates(q.anchor, o.anchor, relation, { distance, distanceMs }))) continue
      }
      if (needle) {
        const hay = foldedOnce(q, [quoteText(p, q), q.description ?? '', ...codes.map((c) => p.codes[c].name)].join('\n'))
        if (!hay.includes(needle)) continue
      }
      out.push(q)
    }
  }
  return out
}

/** A filter described in words, for the headings of reports and results. */
export function describeFilter(p: Project, f: QuoteFilter): string {
  const parts: string[] = []
  if (f.codeIds?.length) {
    const names = f.codeIds.map((id) => p.codes[id]?.name).filter(Boolean)
    const list = names.join(', ')
    const sub = f.includeChildren
    parts.push(
      tr(
        `${f.codeMode === 'all' ? 'with all the codes' : names.length > 1 ? 'with any of the codes' : 'with the code'} ${list}${sub ? ' (and subcodes)' : ''}`,
        `${f.codeMode === 'all' ? 'con todos los códigos' : names.length > 1 ? 'con alguno de los códigos' : 'con el código'} ${list}${sub ? ' (y subcódigos)' : ''}`,
      ),
    )
  }
  if (f.uncoded) parts.push(tr('without a code', 'sin código'))
  const excluded = (f.excludeCodeIds ?? []).map((id) => p.codes[id]?.name).filter(Boolean)
  if (excluded.length) {
    const list = excluded.join(', ')
    parts.push(
      tr(
        `without the ${excluded.length > 1 ? 'codes' : 'code'} ${list}${f.includeChildren ? ' (or their subcodes)' : ''}`,
        `sin ${excluded.length > 1 ? 'los códigos' : 'el código'} ${list}${f.includeChildren ? ' (ni sus subcódigos)' : ''}`,
      ),
    )
  }
  const near = (f.near?.codeIds ?? []).map((id) => p.codes[id]?.name).filter(Boolean)
  if (f.near && near.length) {
    const verb: Record<Relation, string> = {
      superpone: tr('overlapping', 'que se superponen con'),
      dentro: tr('inside', 'dentro de'),
      contiene: tr('containing', 'que contienen'),
      cerca: tr('near', 'cerca de'),
      antes: tr('that come before', 'que aparecen antes de'),
      despues: tr('that come after', 'que aparecen después de'),
    }
    let s = tr(
      `${verb[f.near.relation]} quotes with ${near.join(' or ')}${f.includeChildren ? ' (or their subcodes)' : ''}`,
      `${verb[f.near.relation]} citas de ${near.join(' o ')}${f.includeChildren ? ' (o sus subcódigos)' : ''}`,
    )
    if (f.near.relation === 'cerca') {
      const hasAv = p.sourceOrder.some((id) => p.sources[id]?.kind === 'audio' || p.sources[id]?.kind === 'video')
      const secs = ((f.near.distanceMs ?? NEAR_MS) / 1000).toLocaleString(locale)
      const chars = f.near.distance ?? NEAR_CHARS
      s += tr(
        `, ${chars} ${chars === 1 ? 'character' : 'characters'} apart or less${hasAv ? ` (${secs} s in audio and video)` : ''}`,
        `, a ${chars} caracteres o menos${hasAv ? ` (${secs} s en audio y video)` : ''}`,
      )
    }
    parts.push(s)
  }
  const names = (ids: string[], of: Record<string, { name: string }>) => ids.map((id) => of[id]?.name).join(', ')
  if (f.sourceIds?.length) parts.push(tr('in', 'en') + ` ${names(f.sourceIds, p.sources)}`)
  if (f.setIds?.length) parts.push(tr('in the group', 'en el grupo') + ` ${names(f.setIds, p.sets)}`)
  if (f.variable) parts.push(`${p.variables[f.variable.variableId]?.name ?? 'variable'} = ${f.variable.value || tr('(no value)', '(sin valor)')}`)
  if (f.authorId !== undefined) {
    const who = p.users[f.authorId]?.name
    parts.push(f.authorId ? tr(`by ${who ?? 'unknown user'}`, `de ${who ?? 'usuario desconocido'}`) : tr('without an author', 'sin autor'))
  }
  const text = f.text?.trim()
  if (text) parts.push(tr(`containing “${text}”`, `que contienen «${text}»`))
  return parts.length ? `${tr('Quotes', 'Citas')} ${parts.join(' · ')}` : tr('All quotes', 'Todas las citas')
}

// ───────────────────────── code × document table ─────────────────────────

export type ColumnKind = { by: 'documento' } | { by: 'grupo' } | { by: 'variable'; variableId: string }

export interface Column {
  id: string
  label: string
  /** documents that make up the column */
  sourceIds: string[]
}

export function tableColumns(p: Project, kind: ColumnKind, onlySources?: Set<string>): Column[] {
  const keep = (ids: string[]) => ids.filter((id) => p.sources[id] && (!onlySources || onlySources.has(id)))
  if (kind.by === 'documento') return keep(p.sourceOrder).map((id) => ({ id, label: p.sources[id].name, sourceIds: [id] }))
  if (kind.by === 'grupo') {
    return Object.values(p.sets)
      .filter((g) => g.sourceIds.length)
      .map((g) => ({ id: g.id, label: g.name, sourceIds: keep(g.sourceIds) }))
  }
  const byValue = new Map<string, string[]>()
  for (const id of keep(p.sourceOrder)) {
    const v = formatValue(p.sources[id].variableValues.find((x) => x.variableId === kind.variableId)?.value)
    byValue.set(v, [...(byValue.get(v) ?? []), id])
  }
  return [...byValue.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, locale, { numeric: true })))
    .map(([v, ids]) => ({ id: `valor:${v}`, label: v || tr('(no value)', '(sin valor)'), sourceIds: ids }))
}

export interface CodeTable {
  columns: Column[]
  rows: { code: Code; depth: number; counts: number[]; total: number }[]
  /** total distinct quotes per column (a quote with two codes counts once) */
  columnTotals: number[]
}

/**
 * How many distinct quotes of each code there are in each column. With `includeChildren`, the row of a code also
 * counts those of its subcodes (without counting the same quote twice).
 */
export function codeTable(p: Project, kind: ColumnKind, opts: { includeChildren?: boolean; codeIds?: string[]; onlySources?: Set<string> } = {}): CodeTable {
  const columns = tableColumns(p, kind, opts.onlySources)
  const colOf = new Map<string, number[]>()
  columns.forEach((c, i) => c.sourceIds.forEach((sid) => colOf.set(sid, [...(colOf.get(sid) ?? []), i])))
  // quotes per code
  const quotesByCode = new Map<string, Set<Selection>>()
  for (const q of Object.values(p.selections)) {
    if (!isFragment(q)) continue
    for (const c of codeIdsOf(p, q)) {
      if (!quotesByCode.has(c)) quotesByCode.set(c, new Set())
      quotesByCode.get(c)!.add(q)
    }
  }
  const pick = opts.codeIds ? new Set(opts.codeIds) : undefined
  const rows = codeTree(p)
    .filter(({ code }) => !pick || pick.has(code.id))
    .map(({ code, depth }) => {
      const ids = opts.includeChildren ? withDescendants(p, code.id) : [code.id]
      const quotes = new Set<Selection>()
      for (const id of ids) for (const q of quotesByCode.get(id) ?? []) quotes.add(q)
      const counts = columns.map(() => 0)
      let total = 0
      for (const q of quotes) {
        const cols = colOf.get(q.sourceId)
        if (!cols) continue
        total++
        for (const i of cols) counts[i]++
      }
      return { code, depth, counts, total }
    })
  // Totals in a single pass over the quotes (one per column was slow: 70 documents × 7,000 quotes).
  const columnTotals = columns.map(() => 0)
  for (const q of Object.values(p.selections)) {
    const cols = colOf.get(q.sourceId)
    if (!cols || !isFragment(q) || !codeIdsOf(p, q).some((id) => !pick || pick.has(id))) continue
    // A quote counts once per column even if its document appears twice in it.
    for (const i of new Set(cols)) columnTotals[i]++
  }
  return { columns, rows, columnTotals }
}

/** Quotes of a table cell (to see in detail what is being counted). */
export function cellQuotes(p: Project, codeId: string, column: Column, includeChildren: boolean): Selection[] {
  return filterQuotes(p, { codeIds: [codeId], includeChildren, sourceIds: column.sourceIds })
}

// ───────────────────────── co-occurrence ─────────────────────────

/** Do two quotes of the same document overlap? */
export function overlaps(a: Anchor, b: Anchor): boolean {
  if (a.kind === 'whole' || b.kind === 'whole') return false
  if (a.kind === 'text' && b.kind === 'text') return a.start < b.end && b.start < a.end
  if (a.kind === 'transcript' && b.kind === 'transcript') return a.transcriptId === b.transcriptId && a.start < b.end && b.start < a.end
  if (a.kind === 'av' && b.kind === 'av') return a.beginMs < b.endMs && b.beginMs < a.endMs
  if (a.kind === 'pdf' && b.kind === 'pdf') return a.page === b.page && a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
  if (a.kind === 'picture' && b.kind === 'picture') return a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
  return false
}

export interface CoPair {
  /** times they coincide: quotes with both codes + pairs of distinct quotes that overlap */
  n: number
  /** coefficient c = n / (quotes of A + quotes of B − n), between 0 and 1 */
  c: number
  /** quotes involved, to review them */
  quotes: Selection[]
}

export interface CoMatrix {
  codes: Code[]
  /** quotes of each code */
  totals: number[]
  cell: (i: number, j: number) => CoPair
}

/**
 * Code co-occurrence: two codes coincide when they are on the same quote or on quotes that overlap within the
 * same document (text, PDF page, image region or audio segment).
 */
export function cooccurrence(p: Project, codeIds: string[], onlySources?: Set<string>): CoMatrix {
  const codes = codeIds.map((id) => p.codes[id]).filter((c): c is Code => !!c)
  const quotesOf = codes.map(
    (c) => filterQuotes(p, { codeIds: [c.id] }).filter((q) => !onlySources || onlySources.has(q.sourceId)),
  )
  const totals = quotesOf.map((l) => l.length)
  const cache = new Map<string, CoPair>()
  const cell = (i: number, j: number): CoPair => {
    const key = i < j ? `${i}:${j}` : `${j}:${i}`
    const hit = cache.get(key)
    if (hit) return hit
    let n = 0
    const quotes = new Set<Selection>()
    if (i === j) {
      const r = { n: totals[i], c: 1, quotes: quotesOf[i] }
      cache.set(key, r)
      return r
    }
    const A = quotesOf[i]
    const B = quotesOf[j]
    const inA = new Set(A)
    const inB = new Set(B)
    for (const qa of A) {
      if (inB.has(qa)) {
        n++
        quotes.add(qa)
      }
    }
    for (const qa of A) {
      for (const qb of B) {
        if (qa === qb || qa.sourceId !== qb.sourceId) continue
        // A pair where both quotes have both codes was already counted above.
        if (inB.has(qa) && inA.has(qb)) continue
        if (overlaps(qa.anchor, qb.anchor)) {
          n++
          quotes.add(qa)
          quotes.add(qb)
        }
      }
    }
    const denom = totals[i] + totals[j] - n
    const r = { n, c: denom > 0 ? n / denom : 0, quotes: [...quotes] }
    cache.set(key, r)
    return r
  }
  return { codes, totals, cell }
}

// ───────────────────────── codebook ─────────────────────────

export interface CodebookRow {
  code: Code
  depth: number
  path: string
  /** quotes with this code (without subcodes) */
  quotes: number
  /** documents where it appears */
  documents: number
  groups: string[]
}

export function codebook(p: Project): CodebookRow[] {
  // A single pass over the codings (with thousands of quotes, filtering per code is slow).
  const quotes = new Map<string, Set<string>>()
  const docs = new Map<string, Set<string>>()
  for (const c of Object.values(p.codings)) {
    const q = p.selections[c.selectionId]
    if (!q || !isFragment(q)) continue
    if (!quotes.has(c.codeId)) {
      quotes.set(c.codeId, new Set())
      docs.set(c.codeId, new Set())
    }
    quotes.get(c.codeId)!.add(q.id)
    docs.get(c.codeId)!.add(q.sourceId)
  }
  return codeTree(p).map(({ code, depth }) => {
    return {
      code,
      depth,
      path: fullPath(p, code),
      quotes: quotes.get(code.id)?.size ?? 0,
      documents: docs.get(code.id)?.size ?? 0,
      groups: Object.values(p.sets)
        .filter((g) => g.codeIds.includes(code.id))
        .map((g) => g.name),
    }
  })
}
