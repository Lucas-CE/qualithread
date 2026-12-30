// Agreement between two coders. Pure functions, no interface.
//
// Unit of analysis: the CHARACTER (as in ATLAS.ti for text). For each code, every character of the chosen
// documents ends up "coded" or "not coded" by each coder (unified segmentation: it does not matter how the
// quotes were cut, only which characters they cover). That gives, per code, a 2×2 table:
//
//                     B coded   B did not code
//   A coded              a            b
//   A did not code       c            d          N = a + b + c + d (characters in the documents)
//
// From it we compute:
// - Agreement (%)      = (a + d) / N
// - Overlap            = a / (a + b + c)       (of what either one coded, how much both coded)
// - Cohen's κ          = (po − pe) / (1 − pe), po = (a + d) / N,
//                         pe = [(a + b)(a + c) + (c + d)(b + d)] / N²
// - Krippendorff's α   binary (nominal, 2 coders, no missing data), each character is a unit.
//                         Coincidence matrix: o₁₁ = 2a, o₀₀ = 2d, o₀₁ = o₁₀ = b + c; n = 2N,
//                         n₁ = 2a + b + c, n₀ = 2d + b + c.
//                         α = 1 − Do/De = 1 − (n − 1)(b + c) / (n₀ · n₁)
//   This is the binary α described in the research (all units, coded and not coded). It is not Krippendorff's
//   "unitizing" uα (which weights stretches by their squared length) nor cu-α / Cu-α, which require semantic
//   domains with mutually exclusive codes (pending).
// - Total: the tables of all the chosen codes are added up (each character × code pair is a unit) and the
//   same measures are computed on the sum.
// If there is no variation (e.g. nobody coded anything with that code, or both coded everything) κ and α cannot
// be computed: they stay NaN and the interface shows "—".
//
// What counts: text documents and transcripts (their text). A coding of the whole document covers all its
// text. Quotes in PDF, images, audio and video are left out in this version (they are counted separately so
// the screen can say so). Characters are counted as Unicode code points (an emoji is one), not as UTF-16 units.

import { locale, tr } from '../i18n.ts'
import type { Coding, Project } from '../qdpx/model.ts'
import type { Cell, Sheet } from './office.ts'
import { fullPath } from './query.ts'

/** Coder id for what has no author (e.g. coded in the app before naming anyone). */
export const SIN_AUTOR = ''

/** Who made a coding: its author, or the quote's author if the coding has none. */
export function coderOf(p: Project, c: Coding): string {
  return c.createdBy ?? p.selections[c.selectionId]?.createdBy ?? SIN_AUTOR
}

export function coderName(p: Project, id: string): string {
  return id === SIN_AUTOR ? tr('No author', 'Sin autor') : (p.users[id]?.name ?? tr('Unknown user', 'Usuario desconocido'))
}

export interface Coder {
  id: string
  name: string
  codings: number
}

/** People who coded something, whoever coded the most first. */
export function codersOf(p: Project): Coder[] {
  const n = new Map<string, number>()
  for (const c of Object.values(p.codings)) n.set(coderOf(p, c), (n.get(coderOf(p, c)) ?? 0) + 1)
  return [...n].map(([id, codings]) => ({ id, name: coderName(p, id), codings })).sort((a, b) => b.codings - a.codings || a.name.localeCompare(b.name, locale))
}

/**
 * Pair compared by default. If the person coding on this computer (`me`) coded something, they go first,
 * against the named person who coded the most (no author only if there is nobody else). If not, the two who
 * coded the most.
 */
export function defaultPair(p: Project, me?: string): [string, string] {
  const coders = codersOf(p)
  if (me && coders.some((c) => c.id === me)) {
    const others = coders.filter((c) => c.id !== me)
    return [me, (others.find((c) => c.id !== SIN_AUTOR) ?? others[0])?.id ?? '']
  }
  const a = coders[0]?.id ?? ''
  return [a, coders.find((c) => c.id !== a)?.id ?? '']
}

// ───────────────────────── measures on the 2×2 table ─────────────────────────

export interface Counts {
  /** a: characters both coded */
  both: number
  /** b: only A */
  onlyA: number
  /** c: only B */
  onlyB: number
  /** d: neither */
  neither: number
}

export interface Measures {
  /** (a + d) / N, between 0 and 1 */
  percent: number
  /** a / (a + b + c); NaN if neither coded */
  overlap: number
  kappa: number
  alpha: number
}

export function measures({ both: a, onlyA: b, onlyB: c, neither: d }: Counts): Measures {
  const N = a + b + c + d
  if (N === 0) return { percent: NaN, overlap: NaN, kappa: NaN, alpha: NaN }
  const po = (a + d) / N
  const pe = ((a + b) * (a + c) + (c + d) * (b + d)) / (N * N)
  const n = 2 * N
  const n1 = 2 * a + b + c
  const n0 = 2 * d + b + c
  return {
    percent: po,
    overlap: a + b + c > 0 ? a / (a + b + c) : NaN,
    kappa: pe < 1 ? (po - pe) / (1 - pe) : NaN,
    alpha: n0 > 0 && n1 > 0 ? 1 - ((n - 1) * (b + c)) / (n0 * n1) : NaN,
  }
}

export function addCounts(x: Counts, y: Counts): Counts {
  return { both: x.both + y.both, onlyA: x.onlyA + y.onlyA, onlyB: x.onlyB + y.onlyB, neither: x.neither + y.neither }
}

// ───────────────────────── interpretation ─────────────────────────

export type Verdict = 'confiable' | 'tentativo' | 'insuficiente' | 'sin-dato'

/** Krippendorff's thresholds (2019), the ones the research uses: ≥ 0.800 reliable; 0.667–0.800 tentative. */
export function verdict(alpha: number): Verdict {
  if (!Number.isFinite(alpha)) return 'sin-dato'
  if (alpha >= 0.8) return 'confiable'
  if (alpha >= 0.667) return 'tentativo'
  return 'insuficiente'
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  confiable: tr('Reliable', 'Confiable'),
  tentativo: tr('Tentative', 'Tentativo'),
  insuficiente: tr('Insufficient', 'Insuficiente'),
  'sin-dato': tr('Not computable', 'No calculable'),
}

export const VERDICT_HINT: Record<Verdict, string> = {
  confiable: tr(
    'α ≥ 0.800: you can say the code is applied reliably.',
    'α ≥ 0,800: se puede afirmar que el código se aplica de forma confiable.',
  ),
  tentativo: tr(
    '0.667 ≤ α < 0.800: good only for tentative conclusions; consider reviewing the definition.',
    '0,667 ≤ α < 0,800: sirve solo para conclusiones provisionales; conviene revisar la definición.',
  ),
  insuficiente: tr(
    'α < 0.667: the code is not applied reliably; review the definition and the disagreements.',
    'α < 0,667: el código no se aplica de forma confiable; revisar la definición y los desacuerdos.',
  ),
  'sin-dato': tr(
    'There is no variation (neither applied it, or they applied it to the whole text): it cannot be computed.',
    'No hay variación (ninguno lo aplicó, o lo aplicaron a todo el texto): no se puede calcular.',
  ),
}

/** Landis and Koch's scale (1977) for κ, for reference only. */
export function kappaLabel(k: number): string {
  if (!Number.isFinite(k)) return tr('not computable', 'no calculable')
  if (k < 0) return tr('worse than chance', 'peor que el azar')
  if (k <= 0.2) return tr('slight', 'leve')
  if (k <= 0.4) return tr('fair', 'regular')
  if (k <= 0.6) return tr('moderate', 'moderado')
  if (k <= 0.8) return tr('substantial', 'sustancial')
  return tr('almost perfect', 'casi perfecto')
}

// ───────────────────────── intervals ─────────────────────────

type Iv = [number, number]

/** Joins intervals [start, end) that touch or overlap. */
export function union(ivs: Iv[]): Iv[] {
  const sorted = ivs.filter(([s, e]) => e > s).sort((x, y) => x[0] - y[0])
  const out: Iv[] = []
  for (const [s, e] of sorted) {
    const last = out[out.length - 1]
    if (last && s <= last[1]) last[1] = Math.max(last[1], e)
    else out.push([s, e])
  }
  return out
}

/** Intersection of two lists that are already joined. */
export function intersect(a: Iv[], b: Iv[]): Iv[] {
  const out: Iv[] = []
  let i = 0
  let j = 0
  while (i < a.length && j < b.length) {
    const s = Math.max(a[i][0], b[j][0])
    const e = Math.min(a[i][1], b[j][1])
    if (e > s) out.push([s, e])
    if (a[i][1] < b[j][1]) i++
    else j++
  }
  return out
}

/** What is in `a` and not in `b` (lists already joined). */
export function subtract(a: Iv[], b: Iv[]): Iv[] {
  const out: Iv[] = []
  let j = 0
  for (const [s0, e] of a) {
    let s = s0
    while (j < b.length && b[j][1] <= s) j++
    let k = j
    while (k < b.length && b[k][0] < e) {
      if (b[k][0] > s) out.push([s, b[k][0]])
      s = Math.max(s, b[k][1])
      k++
    }
    if (s < e) out.push([s, e])
  }
  return out
}

/** Counts characters (code points) in [s, e) of a text; fast if the text has no emojis. */
function charCounter(text: string): (s: number, e: number) => number {
  if (!/[\uD800-\uDBFF]/.test(text)) return (s, e) => e - s
  // Prefix count of the "second halves" of surrogate pairs: they are not a character of their own.
  const pre = new Int32Array(text.length + 1)
  const high = (u: number) => u >= 0xd800 && u <= 0xdbff
  const low = (u: number) => u >= 0xdc00 && u <= 0xdfff
  for (let i = 0; i < text.length; i++) {
    const lowOfPair = i > 0 && low(text.charCodeAt(i)) && high(text.charCodeAt(i - 1))
    pre[i + 1] = pre[i] + (lowOfPair ? 1 : 0)
  }
  return (s, e) => e - s - (pre[e] - pre[s])
}

// ───────────────────────── collecting what was coded ─────────────────────────

export interface AgreementOptions {
  coderA: string
  coderB: string
  codeIds: string[]
  /** documents to consider; not given = all */
  sourceIds?: string[]
  /** consider only the documents where both coded something (like ATLAS.ti). Yes by default. */
  onlyCodedByBoth?: boolean
}

/** A text we measure on: a text document or a transcript. */
export interface Stream {
  key: string
  sourceId: string
  transcriptId?: string
  text: string
  chars: number
  count: (s: number, e: number) => number
}

interface Piece {
  iv: Iv
  quoteId: string
}

interface Collected {
  streams: Stream[]
  /** code → stream → coder ('A' | 'B') → stretches */
  pieces: Map<string, Map<string, { A: Piece[]; B: Piece[] }>>
  quotes: Map<string, { A: Set<string>; B: Set<string> }>
  excluded: number
  skippedSources: number
  /** where a coding falls (measured text or transcript) */
  place: (c: Coding) => { st: Stream; iv: Iv } | undefined
  who: (c: Coding) => 'A' | 'B' | undefined
}

function collect(p: Project, o: AgreementOptions): Collected {
  const scope = (o.sourceIds ?? p.sourceOrder).filter((id) => p.sources[id])
  const codes = new Set(o.codeIds)
  const who = (c: Coding): 'A' | 'B' | undefined => {
    const id = coderOf(p, c)
    return id === o.coderA ? 'A' : id === o.coderB ? 'B' : undefined
  }

  // The texts of each chosen document.
  const byKey = new Map<string, Stream>()
  const streamsOf = new Map<string, Stream[]>()
  for (const id of scope) {
    const s = p.sources[id]
    const list: Stream[] = []
    if (s.kind === 'text' && typeof s.text === 'string') list.push(stream(id, undefined, s.text))
    for (const t of s.transcripts) if (typeof t.text === 'string') list.push(stream(id, t.id, t.text))
    streamsOf.set(id, list)
    for (const st of list) byKey.set(st.key, st)
  }

  // Where each coding falls (text or transcript); undefined = left out.
  const place = (c: Coding): { st: Stream; iv: Iv } | undefined => {
    const q = p.selections[c.selectionId]
    if (!q) return undefined
    const a = q.anchor
    const clamp = (st: Stream, s: number, e: number): { st: Stream; iv: Iv } => {
      const s2 = Math.max(0, Math.min(s, st.text.length))
      return { st, iv: [s2, Math.max(s2, Math.min(e, st.text.length))] }
    }
    if (a.kind === 'text') {
      const st = byKey.get(q.sourceId)
      return st && clamp(st, a.start, a.end)
    }
    if (a.kind === 'transcript') {
      const st = byKey.get(`${q.sourceId}#${a.transcriptId}`)
      return st && clamp(st, a.start, a.end)
    }
    if (a.kind === 'whole' && p.sources[q.sourceId]?.kind === 'text') {
      const st = byKey.get(q.sourceId)
      return st && clamp(st, 0, st.text.length)
    }
    return undefined
  }

  // Which documents did each one code (with any code)?
  const inScope = new Set(scope)
  const coded = { A: new Set<string>(), B: new Set<string>() }
  for (const c of Object.values(p.codings)) {
    const w = who(c)
    const q = p.selections[c.selectionId]
    if (w && q && inScope.has(q.sourceId) && place(c)) coded[w].add(q.sourceId)
  }
  const both = (id: string) => coded.A.has(id) && coded.B.has(id)
  const kept = o.onlyCodedByBoth === false ? scope : scope.filter(both)
  const keptSet = new Set(kept)

  const pieces: Collected['pieces'] = new Map()
  const quotes: Collected['quotes'] = new Map(o.codeIds.map((id) => [id, { A: new Set<string>(), B: new Set<string>() }]))
  let excluded = 0
  for (const c of Object.values(p.codings)) {
    if (!codes.has(c.codeId)) continue
    const w = who(c)
    const q = p.selections[c.selectionId]
    if (!w || !q || !keptSet.has(q.sourceId)) continue
    const at = place(c)
    if (!at) {
      excluded++
      continue
    }
    let perCode = pieces.get(c.codeId)
    if (!perCode) pieces.set(c.codeId, (perCode = new Map()))
    let perStream = perCode.get(at.st.key)
    if (!perStream) perCode.set(at.st.key, (perStream = { A: [], B: [] }))
    perStream[w].push({ iv: at.iv, quoteId: q.id })
    quotes.get(c.codeId)![w].add(q.id)
  }
  return {
    streams: kept.flatMap((id) => streamsOf.get(id) ?? []),
    pieces,
    quotes,
    excluded,
    skippedSources: scope.length - kept.length,
    place: (c) => (keptSet.has(p.selections[c.selectionId]?.sourceId ?? '') ? place(c) : undefined),
    who,
  }
}

function stream(sourceId: string, transcriptId: string | undefined, text: string): Stream {
  const count = charCounter(text)
  return { key: transcriptId ? `${sourceId}#${transcriptId}` : sourceId, sourceId, transcriptId, text, chars: count(0, text.length), count }
}

const lengthOf = (st: Stream, ivs: Iv[]) => ivs.reduce((n, [s, e]) => n + st.count(s, e), 0)

// ───────────────────────── result ─────────────────────────

export interface CodeAgreement extends Measures {
  codeId: string
  counts: Counts
  /** distinct quotes with this code, for each coder */
  quotesA: number
  quotesB: number
}

export interface Agreement {
  /** measured texts (documents and transcripts) */
  streams: { sourceId: string; transcriptId?: string; chars: number }[]
  documents: number
  /** N: characters in the measured texts */
  chars: number
  rows: CodeAgreement[]
  total: Measures & { counts: Counts; quotesA: number; quotesB: number }
  /** codings by A or B with these codes that are left out (PDF, image, audio, video) */
  excluded: number
  /** chosen documents left out because they were not coded by both */
  skippedSources: number
}

export function agreement(p: Project, o: AgreementOptions): Agreement {
  const col = collect(p, o)
  const N = col.streams.reduce((n, st) => n + st.chars, 0)
  const rows: CodeAgreement[] = o.codeIds.map((codeId) => {
    let both = 0
    let onlyA = 0
    let onlyB = 0
    for (const st of col.streams) {
      const ps = col.pieces.get(codeId)?.get(st.key)
      if (!ps) continue
      const A = union(ps.A.map((x) => [...x.iv] as Iv))
      const B = union(ps.B.map((x) => [...x.iv] as Iv))
      const ab = lengthOf(st, intersect(A, B))
      both += ab
      onlyA += lengthOf(st, A) - ab
      onlyB += lengthOf(st, B) - ab
    }
    const counts = { both, onlyA, onlyB, neither: N - both - onlyA - onlyB }
    const q = col.quotes.get(codeId)!
    return { codeId, counts, quotesA: q.A.size, quotesB: q.B.size, ...measures(counts) }
  })
  const counts = rows.reduce((t, r) => addCounts(t, r.counts), { both: 0, onlyA: 0, onlyB: 0, neither: 0 })
  const allA = new Set<string>()
  const allB = new Set<string>()
  for (const q of col.quotes.values()) {
    q.A.forEach((id) => allA.add(id))
    q.B.forEach((id) => allB.add(id))
  }
  return {
    streams: col.streams.map(({ sourceId, transcriptId, chars }) => ({ sourceId, transcriptId, chars })),
    documents: new Set(col.streams.map((s) => s.sourceId)).size,
    chars: N,
    rows,
    total: { counts, quotesA: allA.size, quotesB: allB.size, ...measures(counts) },
    excluded: col.excluded,
    skippedSources: col.skippedSources,
  }
}

export interface Disagreement {
  sourceId: string
  transcriptId?: string
  /** UTF-16 positions in the text of the document (or of the transcript) */
  start: number
  end: number
  /** who coded it (the other did not) */
  who: 'A' | 'B'
  /** a quote by whoever coded it that covers the passage (to open it) */
  quoteId: string
  chars: number
  /** codes the other did apply to part of that passage (e.g. saw it as something else) */
  otherCodeIds: string[]
}

/** Passages of a code that one coded and the other did not, in document order. */
export function disagreements(p: Project, o: AgreementOptions, codeId: string): Disagreement[] {
  return disagreementsByCode(p, { ...o, codeIds: [codeId] }).get(codeId) ?? []
}

/** The same for all the chosen codes, going through the project only once (for Excel). */
export function disagreementsByCode(p: Project, o: AgreementOptions): Map<string, Disagreement[]> {
  const col = collect(p, o)
  // What each one coded, with any code, per text: to say "the other saw it as X".
  const coded = new Map<string, { A: { iv: Iv; codeId: string }[]; B: { iv: Iv; codeId: string }[] }>()
  for (const c of Object.values(p.codings)) {
    const w = col.who(c)
    const at = w && col.place(c)
    if (!w || !at) continue
    let e = coded.get(at.st.key)
    if (!e) coded.set(at.st.key, (e = { A: [], B: [] }))
    e[w].push({ iv: at.iv, codeId: c.codeId })
  }
  const result = new Map<string, Disagreement[]>()
  for (const codeId of o.codeIds) {
    const out: Disagreement[] = []
    for (const st of col.streams) {
      const ps = col.pieces.get(codeId)?.get(st.key)
      if (!ps) continue
      const A = union(ps.A.map((x) => [...x.iv] as Iv))
      const B = union(ps.B.map((x) => [...x.iv] as Iv))
      const here: Disagreement[] = []
      const add = (who: 'A' | 'B', ivs: Iv[], own: Piece[]) => {
        const theirs = coded.get(st.key)?.[who === 'A' ? 'B' : 'A'] ?? []
        for (const [s, e] of ivs) {
          const quoteId = own.find((x) => x.iv[0] <= s && s < x.iv[1])?.quoteId ?? own[0].quoteId
          const otherCodeIds = [...new Set(theirs.filter((x) => x.codeId !== codeId && x.iv[0] < e && s < x.iv[1]).map((x) => x.codeId))]
          here.push({ sourceId: st.sourceId, transcriptId: st.transcriptId, start: s, end: e, who, quoteId, chars: st.count(s, e), otherCodeIds })
        }
      }
      add('A', subtract(A, B), ps.A)
      add('B', subtract(B, A), ps.B)
      out.push(...here.sort((x, y) => x.start - y.start || (x.who < y.who ? -1 : 1)))
    }
    result.set(codeId, out)
  }
  return result
}

// ───────────────────────── Excel ─────────────────────────

const r3 = (x: number): Cell => (Number.isFinite(x) ? Math.round(x * 1000) / 1000 : '—')

/** Sheets for Excel: table per code with the total, the disagreements and the method. */
export function agreementSheets(p: Project, o: AgreementOptions, r: Agreement): Sheet[] {
  const A = coderName(p, o.coderA)
  const B = coderName(p, o.coderB)
  const head = [
    tr('Code', 'Código'),
    tr(`${A}: quotes`, `Citas ${A}`),
    tr(`${B}: quotes`, `Citas ${B}`),
    tr(`${A}: characters`, `Caracteres ${A}`),
    tr(`${B}: characters`, `Caracteres ${B}`),
    tr('Characters in common', 'Caracteres en común'),
    tr('Overlap', 'Solapamiento'),
    tr('Agreement (%)', 'Acuerdo (%)'),
    tr("Cohen's κ", 'κ de Cohen'),
    tr("Krippendorff's α", 'α de Krippendorff'),
    tr('Interpretation', 'Interpretación'),
  ]
  const row = (name: string, x: Measures & { counts: Counts; quotesA: number; quotesB: number }): Cell[] => [
    name,
    x.quotesA,
    x.quotesB,
    x.counts.both + x.counts.onlyA,
    x.counts.both + x.counts.onlyB,
    x.counts.both,
    r3(x.overlap),
    Number.isFinite(x.percent) ? Math.round(x.percent * 1000) / 10 : '—',
    r3(x.kappa),
    r3(x.alpha),
    VERDICT_LABEL[verdict(x.alpha)],
  ]
  const table: Sheet = {
    name: tr('Agreement', 'Acuerdo'),
    rows: [head, ...r.rows.map((x) => row(p.codes[x.codeId] ? fullPath(p, p.codes[x.codeId]) : x.codeId, x)), row(tr('Total (all codes)', 'Total (todos los códigos)'), r.total)],
    widths: [38, 10, 10, 13, 13, 13, 13, 12, 11, 16, 14],
  }
  const dis: Cell[][] = [
    [
      tr('Code', 'Código'),
      tr('Document', 'Documento'),
      tr('Coded by', 'Lo codificó'),
      tr('Not coded by', 'No lo codificó'),
      tr('Characters', 'Caracteres'),
      tr('The other coded it with', 'El otro lo codificó con'),
      tr('Text', 'Texto'),
    ],
  ]
  const byCode = disagreementsByCode(p, o)
  for (const x of r.rows) {
    for (const d of byCode.get(x.codeId) ?? []) {
      const src = p.sources[d.sourceId]
      const text = d.transcriptId ? src.transcripts.find((t) => t.id === d.transcriptId)?.text : src.text
      const alt = d.otherCodeIds.map((id) => p.codes[id]?.name ?? '').join(', ')
      dis.push([p.codes[x.codeId]?.name ?? x.codeId, src.name, d.who === 'A' ? A : B, d.who === 'A' ? B : A, d.chars, alt, (text ?? '').slice(d.start, d.end)])
    }
  }
  const method: Cell[][] = [
    [tr('Item', 'Dato'), tr('Value', 'Valor')],
    [tr('Coder A', 'Codificador A'), A],
    [tr('Coder B', 'Codificador B'), B],
    [tr('Documents measured', 'Documentos medidos'), r.documents],
    [tr('Characters (N)', 'Caracteres (N)'), r.chars],
    [tr('Chosen documents not coded by both (left out)', 'Documentos elegidos que no codificaron los dos (fuera)'), r.skippedSources],
    [tr('Codings in PDF, image, audio or video (left out)', 'Codificaciones en PDF, imagen, audio o video (fuera)'), r.excluded],
    [
      tr('Unit of analysis', 'Unidad de análisis'),
      tr('Each character (Unicode code point) of the text of the documents and transcripts', 'Cada carácter (punto de código Unicode) del texto de los documentos y transcripciones'),
    ],
    [
      tr('Agreement (%)', 'Acuerdo (%)'),
      tr('(a + d) / N; a = coded by both, b = only A, c = only B, d = by neither', '(a + d) / N; a = codificado por los dos, b = solo A, c = solo B, d = por ninguno'),
    ],
    [tr('Overlap', 'Solapamiento'), 'a / (a + b + c)'],
    [tr("Cohen's κ", 'κ de Cohen'), '(po − pe) / (1 − pe); po = (a + d) / N; pe = [(a + b)(a + c) + (c + d)(b + d)] / N²'],
    [
      tr("Krippendorff's α (binary)", 'α de Krippendorff (binario)'),
      tr(
        '1 − (n − 1)(b + c) / (n₀ · n₁); n = 2N; n₁ = 2a + b + c; n₀ = 2d + b + c (nominal, 2 coders)',
        '1 − (n − 1)(b + c) / (n₀ · n₁); n = 2N; n₁ = 2a + b + c; n₀ = 2d + b + c (nominal, 2 codificadores)',
      ),
    ],
    ['Total', tr('The tables of all the codes are added up and the same measures are computed', 'Se suman las tablas de todos los códigos y se calculan las mismas medidas')],
    [
      tr('Interpretation (Krippendorff 2019)', 'Interpretación (Krippendorff 2019)'),
      tr('α ≥ 0.800 reliable; 0.667 ≤ α < 0.800 tentative; α < 0.667 insufficient', 'α ≥ 0,800 confiable; 0,667 ≤ α < 0,800 tentativo; α < 0,667 insuficiente'),
    ],
    [
      tr('κ scale (Landis and Koch 1977)', 'Escala de κ (Landis y Koch 1977)'),
      tr(
        '≤ 0.20 slight; ≤ 0.40 fair; ≤ 0.60 moderate; ≤ 0.80 substantial; > 0.80 almost perfect',
        '≤ 0,20 leve; ≤ 0,40 regular; ≤ 0,60 moderado; ≤ 0,80 sustancial; > 0,80 casi perfecto',
      ),
    ],
    [tr('Date', 'Fecha'), new Date().toLocaleString(locale)],
  ]
  return [
    table,
    { name: tr('Disagreements', 'Desacuerdos'), rows: dis, widths: [28, 32, 18, 18, 11, 28, 90] },
    { name: tr('Method', 'Método'), rows: method, widths: [48, 100] },
  ]
}
