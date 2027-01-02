// Contents of the reports (what goes in each Word or Excel file). The numbers come from query.ts, the same ones
// shown on screen.

import { plainNotes } from '../store/study.ts'
import { locale, tr } from '../i18n.ts'
import type { Project, Selection } from '../qdpx/model.ts'
import { coderName, coderOf, SIN_AUTOR } from './agreement.ts'
import type { Block, Cell, Sheet } from './office.ts'
import { quoteRefs } from './quoteRefs.ts'
import { codebook, codeIdsOf, formatValue, fullPath, quoteText, quoteWhere, type CodeTable, type CoMatrix } from './query.ts'

const n = (x: number, one: string, many: string) => `${x.toLocaleString(locale)} ${x === 1 ? one : many}`
const nQuotes = (x: number) => n(x, tr('quote', 'cita'), tr('quotes', 'citas'))
const nDocuments = (x: number) => n(x, tr('document', 'documento'), tr('documents', 'documentos'))

function today(): string {
  return new Date().toLocaleDateString(locale, { dateStyle: 'long' })
}
const generated = () => tr(`generated on ${today()}`, `generado el ${today()}`)

function variableColumns(p: Project) {
  return Object.values(p.variables).sort((a, b) => a.name.localeCompare(b.name, locale))
}

// ───────────────────────── codebook ─────────────────────────

export function codebookSheet(p: Project): Sheet {
  const rows: Cell[][] = [
    [tr('Code', 'Código'), tr('Path', 'Ruta'), tr('Definition', 'Definición'), tr('Quotes', 'Citas'), tr('Documents', 'Documentos'), tr('Groups', 'Grupos'), 'Color'],
  ]
  for (const r of codebook(p)) {
    rows.push([`${'   '.repeat(r.depth)}${r.code.name}`, r.path, r.code.description ?? '', r.quotes, r.documents, r.groups.join(', '), r.code.color ?? ''])
  }
  return { name: tr('Codebook', 'Libro de códigos'), rows, widths: [32, 40, 60, 8, 12, 24, 10] }
}

export function codebookDoc(p: Project): Block[] {
  const rows = codebook(p)
  const out: Block[] = [
    { t: 'title', text: `${tr('Codebook', 'Libro de códigos')} — ${p.name}` },
    { t: 'meta', text: `${n(rows.length, tr('code', 'código'), tr('codes', 'códigos'))} · ${generated()}` },
  ]
  for (const r of rows) {
    const h = r.depth === 0 ? 'h2' : 'h3'
    out.push({ t: h, text: r.depth ? r.path : r.code.name })
    out.push({
      t: 'meta',
      text: [nQuotes(r.quotes), nDocuments(r.documents), r.groups.length ? `${tr('groups', 'grupos')}: ${r.groups.join(', ')}` : ''].filter(Boolean).join(' · '),
    })
    out.push(r.code.description ? { t: 'p', text: r.code.description } : { t: 'meta', text: tr('No definition.', 'Sin definición.') })
  }
  return out
}

// ───────────────────────── authors ─────────────────────────

/** In Word, the author of each quote is only noted if more than one person codes in the project. */
export function showAuthors(p: Project): boolean {
  return Object.keys(p.users).length > 1
}

const andList = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${tr('and', 'y')} ${xs[xs.length - 1]}` : (xs[0] ?? ''))

/** Who coded the quote (with that code, if given), in order: '' = no author. */
function codersOfQuote(p: Project, q: Selection, codeId?: string): string[] {
  const out = new Set<string>()
  for (const id of q.codingIds) {
    const c = p.codings[id]
    if (c && p.codes[c.codeId] && (!codeId || c.codeId === codeId)) out.add(coderOf(p, c))
  }
  return [...out]
}

/**
 * "by Ana", and who else coded it if it is not the person who created the quote: "by Ana, also coded by Beto".
 * With `codeId`, only whoever coded it with that code counts. Empty if there is nothing to say.
 */
export function authorNote(p: Project, q: Selection, codeId?: string): string {
  const own = q.createdBy ?? SIN_AUTOR
  const coders = codersOfQuote(p, q, codeId)
  const others = coders.filter((id) => id !== own && id !== SIN_AUTOR).map((id) => coderName(p, id))
  return [
    own !== SIN_AUTOR ? tr(`by ${coderName(p, own)}`, `por ${coderName(p, own)}`) : '',
    others.length
      ? coders.includes(own)
        ? tr(`also coded by ${andList(others)}`, `codificada también por ${andList(others)}`)
        : tr(`coded by ${andList(others)}`, `codificada por ${andList(others)}`)
      : '',
  ]
    .filter(Boolean)
    .join(', ')
}

// ───────────────────────── quotes ─────────────────────────

export function quotesSheet(p: Project, quotes: Selection[], name = tr('Quotes', 'Citas')): Sheet {
  const vars = variableColumns(p)
  // With someone named in the project, the author always goes in the spreadsheet (you can filter by it).
  const authors = Object.keys(p.users).length > 0
  const ref = quoteRefs(p)
  // The number shown on screen (3:12), to find the quote again; projects without numbers go without the column.
  const numbered = quotes.some((q) => ref(q))
  const rows: Cell[][] = [
    [
      ...(numbered ? [tr('No.', 'N.º')] : []),
      tr('Document', 'Documento'),
      tr('Location', 'Ubicación'),
      tr('Quote', 'Cita'),
      tr('Codes', 'Códigos'),
      tr('Comment', 'Comentario'),
      ...(authors ? [tr('Quote author', 'Autor de la cita'), tr('Coded by', 'Codificada por')] : []),
      ...vars.map((v) => v.name),
    ],
  ]
  for (const q of quotes) {
    const src = p.sources[q.sourceId]
    rows.push([
      ...(numbered ? [ref(q)] : []),
      src?.name ?? '',
      quoteWhere(q.anchor, p.sources[q.sourceId]?.text),
      quoteText(p, q),
      codeIdsOf(p, q)
        .map((id) => fullPath(p, p.codes[id]))
        .join('; '),
      q.description ?? '',
      ...(authors ? [q.createdBy ? coderName(p, q.createdBy) : '', codersOfQuote(p, q).map((id) => coderName(p, id)).join('; ')] : []),
      ...vars.map((v) => formatValue(src?.variableValues.find((x) => x.variableId === v.id)?.value)),
    ])
  }
  return { name, rows, widths: [...(numbered ? [8] : []), 24, 14, 80, 36, 40, ...(authors ? [18, 24] : []), ...vars.map(() => 14)] }
}

const quoteWord = (ref: string) => (ref ? `${tr('Quote', 'Cita')} ${ref}` : '')

function quoteBlocks(p: Project, q: Selection, ref: string, skipCode?: string): Block[] {
  const src = p.sources[q.sourceId]
  const others = codeIdsOf(p, q)
    .filter((id) => id !== skipCode)
    .map((id) => p.codes[id].name)
  const out: Block[] = [
    {
      t: 'meta',
      text: [quoteWord(ref), src?.name ?? tr('Document', 'Documento'), quoteWhere(q.anchor, p.sources[q.sourceId]?.text), showAuthors(p) ? authorNote(p, q, skipCode) : '', others.length ? `${tr('also', 'también')}: ${others.join(', ')}` : '']
        .filter(Boolean)
        .join(' · '),
    },
    { t: 'quote', text: quoteText(p, q) || tr('(no text)', '(sin texto)') },
  ]
  if (q.description) out.push({ t: 'p', text: `${tr('Comment', 'Comentario')}: ${q.description}` })
  return out
}

/** Quotes grouped by code, in tree order. A quote with two codes appears under both. */
export function quotesByCodeDoc(p: Project, codeIds: string[], quotes: Selection[], subtitle?: string): Block[] {
  const allowed = new Set(quotes)
  const ref = quoteRefs(p)
  const out: Block[] = [
    { t: 'title', text: `${tr('Quotes by code', 'Citas por código')} — ${p.name}` },
    { t: 'meta', text: [subtitle, generated()].filter(Boolean).join(' · ') },
  ]
  for (const id of codeIds) {
    const code = p.codes[id]
    if (!code) continue
    const list = quotes.filter((q) => allowed.has(q) && codeIdsOf(p, q).includes(id))
    out.push({ t: 'h1', text: fullPath(p, code) })
    out.push({ t: 'meta', text: `${nQuotes(list.length)} ${tr('in', 'en')} ${nDocuments(new Set(list.map((q) => q.sourceId)).size)}` })
    if (code.description) out.push({ t: 'p', text: code.description })
    for (const q of list) out.push(...quoteBlocks(p, q, ref(q), id))
  }
  return out
}

/** Plain list of quotes (the one from the search), in the order they appear in the documents. */
export function quotesDoc(p: Project, quotes: Selection[], subtitle?: string): Block[] {
  const out: Block[] = [
    { t: 'title', text: `${tr('Quotes', 'Citas')} — ${p.name}` },
    { t: 'meta', text: [subtitle, nQuotes(quotes.length), generated()].filter(Boolean).join(' · ') },
  ]
  const ref = quoteRefs(p)
  let last = ''
  for (const q of quotes) {
    if (q.sourceId !== last) {
      out.push({ t: 'h2', text: p.sources[q.sourceId]?.name ?? tr('Document', 'Documento') })
      last = q.sourceId
    }
    const codes = codeIdsOf(p, q).map((id) => p.codes[id].name)
    out.push({ t: 'meta', text: [quoteWord(ref(q)), quoteWhere(q.anchor, p.sources[q.sourceId]?.text), codes.length ? codes.join(', ') : tr('no code', 'sin código'), showAuthors(p) ? authorNote(p, q) : ''].filter(Boolean).join(' · ') })
    out.push({ t: 'quote', text: quoteText(p, q) || tr('(no text)', '(sin texto)') })
    if (q.description) out.push({ t: 'p', text: `${tr('Comment', 'Comentario')}: ${q.description}` })
  }
  return out
}

// ───────────────────────── tables ─────────────────────────

export function codeTableSheet(t: CodeTable, title: string): Sheet {
  const rows: Cell[][] = [[tr('Code', 'Código'), ...t.columns.map((c) => c.label), 'Total']]
  for (const r of t.rows) rows.push([`${'   '.repeat(r.depth)}${r.code.name}`, ...r.counts, r.total])
  rows.push([tr('Total quotes', 'Total de citas'), ...t.columnTotals, null])
  return { name: title, rows, widths: [36, ...t.columns.map(() => 14), 10] }
}

export function codeTableDoc(p: Project, t: CodeTable, title: string): Block[] {
  return [
    { t: 'title', text: `${title} — ${p.name}` },
    { t: 'meta', text: `${tr('Number of quotes', 'Número de citas')} · ${generated()}` },
    {
      t: 'table',
      rows: [
        [tr('Code', 'Código'), ...t.columns.map((c) => c.label), 'Total'],
        ...t.rows.map((r) => [`${'  '.repeat(r.depth)}${r.code.name}`, ...r.counts.map(String), String(r.total)]),
        [tr('Total quotes', 'Total de citas'), ...t.columnTotals.map(String), ''],
      ],
    },
  ]
}

export function coocSheet(m: CoMatrix, coefficient: boolean): Sheet {
  const rows: Cell[][] = [['', ...m.codes.map((c) => c.name)]]
  m.codes.forEach((c, i) => {
    rows.push([
      `${c.name} (${m.totals[i]})`,
      ...m.codes.map((_, j) => (i === j ? null : coefficient ? Math.round(m.cell(i, j).c * 100) / 100 : m.cell(i, j).n)),
    ])
  })
  return { name: coefficient ? tr('Coefficient c', 'Coeficiente c') : tr('Co-occurrence', 'Co-ocurrencia'), rows, widths: [32, ...m.codes.map(() => 14)] }
}

// ───────────────────────── memos ─────────────────────────

export function memosDoc(p: Project): Block[] {
  const notes = plainNotes(p)
  const ref = quoteRefs(p)
  const aboutQuote = (id: string) => {
    const q = p.selections[id]
    const t = quoteText(p, q).replace(/\s+/g, ' ').trim()
    const short = t.length > 160 ? `${t.slice(0, 160)}…` : t
    const doc = p.sources[q.sourceId]?.name ?? tr('Document', 'Documento')
    const num = ref(q) ? ` ${ref(q)}` : ''
    return tr(`the quote${num} “${short}” (${doc}, ${quoteWhere(q.anchor, p.sources[q.sourceId]?.text)})`, `la cita${num} «${short}» (${doc}, ${quoteWhere(q.anchor, p.sources[q.sourceId]?.text)})`)
  }
  const target = (id: string) =>
    p.codes[id]
      ? tr(`code ${p.codes[id].name}`, `código ${p.codes[id].name}`)
      : p.sources[id]
        ? tr(`document ${p.sources[id].name}`, `documento ${p.sources[id].name}`)
        : p.selections[id]
          ? aboutQuote(id)
          : tr('another object', 'otro objeto')
  const out: Block[] = [
    { t: 'title', text: `Memos — ${p.name}` },
    { t: 'meta', text: `${n(notes.length, 'memo', 'memos')} · ${generated()}` },
  ]
  for (const m of notes) {
    out.push({ t: 'h2', text: m.name })
    const meta = [
      m.created ? new Date(m.created).toLocaleDateString(locale) : '',
      showAuthors(p) && m.createdBy ? tr(`by ${coderName(p, m.createdBy)}`, `por ${coderName(p, m.createdBy)}`) : '',
      p.projectNoteIds.includes(m.id) ? tr('project memo', 'memo del proyecto') : '',
      m.targetIds.length ? `${tr('about', 'sobre')} ${m.targetIds.map(target).join(', ')}` : '',
    ].filter(Boolean)
    if (meta.length) out.push({ t: 'meta', text: meta.join(' · ') })
    for (const para of (m.text || tr('(empty)', '(vacío)')).split(/\n{2,}/)) out.push({ t: 'p', text: para })
  }
  return out
}

/** Safe file name from the name of the project and of the report. */
export function reportFileName(p: Project, what: string, ext: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  return `${clean(p.name) || tr('Project', 'Proyecto')} - ${clean(what)}.${ext}`
}
