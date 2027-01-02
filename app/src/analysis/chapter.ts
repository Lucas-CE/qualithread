// The written text of the findings and of the chapter: a few marks inside plain text, so the memo that holds it can be
// read in any program. Paragraphs are separated by an empty line; “## ” starts a heading and “> ” a quote from a book;
// **bold**, *italic*, [^footnote] and {{fact}}, a figure of the project that is always up to date.

import { locale, tr } from '../i18n.ts'
import type { Project, Selection } from '../qdpx/model.ts'
import { textBetween } from '../qdpx/transcripts.ts'
import { beliefOf, chapterOf, docLabel, findingsOf, METHOD, peopleOf, splitSources, studyOf, type Finding, type Part, type Placed } from '../store/study.ts'
import { applyChanges, type TextChange } from '../qdpx/textEdit.ts'
import type { Block, Run } from './office.ts'
import { onePerPassage } from './passages.ts'
import { quoteText, quoteWhere } from './query.ts'

export type Inline = { t: 'text'; text: string; b?: boolean; i?: boolean } | { t: 'note'; text: string } | { t: 'fact'; key: string }
export interface Paragraph {
  kind: 'p' | 'heading' | 'excerpt'
  inline: Inline[]
}

const PREFIX = { p: '', heading: '## ', excerpt: '> ' } as const

export function parseText(text: string): Paragraph[] {
  return text
    .split(/\n[ \t]*\n\s*/)
    .filter((x) => x.trim())
    .map((raw) => {
      const body = raw.replace(/^\n+|\n+$/g, '')
      const kind = body.startsWith('## ') ? 'heading' : body.startsWith('> ') ? 'excerpt' : 'p'
      return { kind, inline: parseInline(body.slice(PREFIX[kind].length)) }
    })
}

/** Invisible, between two pieces whose marks would touch (*a* and ***b***) and be read as one. */
const GAP = '\u200b'

function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  let b = false
  let i = false
  let buf = ''
  const flush = () => {
    if (buf) out.push({ t: 'text', text: buf, ...(b ? { b } : {}), ...(i ? { i } : {}) })
    buf = ''
  }
  for (let k = 0; k < s.length; ) {
    const rest = s.slice(k, k + 400)
    const fact = s[k] === '{' ? /^\{\{([\w:.-]{1,80})\}\}/.exec(rest) : null
    const end = s.startsWith('[^', k) ? closing(s, k + 2) : -1
    if (s[k] === GAP) k++
    else if (s[k] === '\\' && /[\\*[{#>]/.test(s[k + 1] ?? '')) {
      buf += s[k + 1]
      k += 2
    } else if (fact) {
      flush()
      out.push({ t: 'fact', key: fact[1] })
      k += fact[0].length
    } else if (end > 0) {
      flush()
      out.push({ t: 'note', text: s.slice(k + 2, end).replace(/\\([\\\]])/g, '$1') })
      k = end + 1
    } else if (s.startsWith('**', k) && (b || s.indexOf('**', k + 2) > 0)) {
      flush()
      b = !b
      k += 2
    } else if (s[k] === '*' && (i || /^\*[^\s*]/.test(rest)) && (i || s.indexOf('*', k + 1) > 0)) {
      flush()
      i = !i
      k++
    } else buf += s[k++]
  }
  flush()
  return out
}
function closing(s: string, from: number): number {
  for (let k = from; k < s.length; k++) {
    if (s[k] === '\\') k++
    else if (s[k] === ']') return k
  }
  return -1
}

const escapeText = (s: string) => s.replaceAll(GAP, '').replace(/\\(?=[\\*[{#>]|$)|\*|\[(?=\^)|\{(?=\{)/g, '\\$&')

export function writeText(paragraphs: Paragraph[]): string {
  return paragraphs
    .map((p) => {
      const body = p.inline
        .map((x) => {
          if (x.t === 'fact') return `{{${x.key}}}`
          if (x.t === 'note') return `[^${x.text.replace(/[\\\]]/g, '\\$&')}]`
          // Marks hug the words: “** word**” would not be read back.
          const [, before, core, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(x.text)!
          const mark = `${x.b ? '**' : ''}${x.i ? '*' : ''}`
          return core && mark ? `${before}${mark}${escapeText(core)}${[...mark].reverse().join('')}${after}` : escapeText(x.text)
        })
        .reduce((a, x, k) => a + (a.endsWith('*') && x.startsWith('*') && p.inline[k - 1].t === 'text' ? GAP : '') + x, '')
        .replace(/\n\s*\n+/g, '\n')
        .trim()
      return body && PREFIX[p.kind] + (p.kind === 'p' ? body.replace(/^(?=## |> )/, '\\') : body)
    })
    .filter(Boolean)
    .join('\n\n')
}

/** Replaces pieces of a written text by what is read (a name half in bold is still that name), keeping the format. */
export function replaceWritten(text: string, changesIn: (visible: string) => TextChange[]): string {
  let touched = false
  const plain = (s: string) => {
    const changes = changesIn(s)
    touched ||= changes.length > 0
    return applyChanges(s, changes)
  }
  const paragraphs = parseText(text).map((p): Paragraph => {
    // Footnotes do not separate what is read before and after them; a figure does.
    const visible = p.inline.map((x) => (x.t === 'text' ? x.text : x.t === 'fact' ? '\n' : '')).join('')
    const changes = changesIn(visible)
    touched ||= changes.length > 0
    let at = 0
    const inline = p.inline.map((x): Inline => {
      if (x.t === 'note') return { t: 'note', text: plain(x.text) }
      const from = at
      at += x.t === 'text' ? x.text.length : 1
      if (x.t === 'fact') return x
      // The replacement goes where the name starts; what is left of the name in the next pieces is removed.
      const own = changes
        .filter((c) => c.start < at && c.end > from)
        .map((c) => ({ start: Math.max(c.start, from) - from, end: Math.min(c.end, at) - from, insert: c.start >= from ? c.insert : '' }))
      return { ...x, text: applyChanges(x.text, own) }
    })
    return { ...p, inline }
  })
  return touched ? writeText(paragraphs) : text
}

/** The same phrases at the same place after the text was edited somewhere else, paragraph by paragraph. */
export function keepPlaces(before: string, after: string, placed: Placed[]): Placed[] {
  const split = (s: string) => parseText(s).map((p) => writeText([p]))
  const a = split(before)
  const b = split(after)
  let head = 0
  while (head < a.length && head < b.length && a[head] === b[head]) head++
  let tail = 0
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  return placed.map((x) => {
    if (x.after <= head) return x
    if (x.after >= a.length - tail) return { ...x, after: x.after + b.length - a.length }
    return { ...x, after: Math.min(x.after, b.length - tail) }
  })
}

// ───────────────────────── facts ─────────────────────────

const count = (n: number, one: string, many: string) => `${n.toLocaleString(locale)} ${n === 1 ? one : many}`
export const quoted = (s: string) => tr(`“${s}”`, `«${s}»`)

/** What the project knows about the analysis, as text ready to go in a sentence. undefined: it does not apply. */
export function factText(p: Project, key: string): string | undefined {
  const { interviews, others } = splitSources(p)
  const inInterviews = new Set(interviews.map((s) => s.id))
  const quotes = () => Object.values(onePerPassage(p).selections).filter((q) => q.anchor.kind !== 'whole' && inInterviews.has(q.sourceId))
  const phrase = (n: number) => count(n, tr('phrase', 'frase'), tr('phrases', 'frases'))
  const before = /^before:(.+)$/.exec(key)
  if (before) {
    const f = findingsOf(p).find((x) => x.id === before[1])
    return f && f.versions.length > 1 ? quoted(f.versions[0].text) : undefined
  }
  const versions = studyOf(p)?.data.versions ?? []
  switch (key) {
    case 'interviews':
      return count(interviews.length, tr('interview', 'entrevista'), tr('interviews', 'entrevistas'))
    case 'marked': {
      const ids = new Set(quotes().map((q) => q.sourceId))
      return ids.size ? tr(`${ids.size.toLocaleString(locale)} of them`, `${ids.size.toLocaleString(locale)} de ellas`) : undefined
    }
    case 'others':
      return others.length ? count(others.length, tr('other document', 'documento más'), tr('other documents', 'documentos más')) : undefined
    case 'phrases':
      return phrase(quotes().length)
    case 'labels': {
      const used = new Set(quotes().flatMap((q) => q.codingIds.map((c) => p.codings[c]?.codeId)))
      return used.size ? count(used.size, tr('label', 'etiqueta'), tr('labels', 'etiquetas')) : undefined
    }
    case 'findings':
      return findingsOf(p).length ? count(findingsOf(p).length, tr('finding', 'hallazgo'), tr('findings', 'hallazgos')) : undefined
    case 'against': {
      const n = new Set(findingsOf(p).flatMap((f) => f.against)).size
      return n ? phrase(n) : undefined
    }
    case 'question':
      return versions.length ? quoted(versions.at(-1)!.text) : undefined
    case 'first-question':
      return versions.length > 1 ? quoted(versions[0].text) : undefined
    case 'belief': {
      const b = beliefOf(p)
      return b && quoted(b.text.replace(/\s+/g, ' ').replace(/\.$/, ''))
    }
  }
  return undefined
}

export const FACT_LABEL: Record<string, string> = {
  interviews: tr('Interviews', 'Entrevistas'),
  others: tr('Other documents', 'Otros documentos'),
  phrases: tr('Phrases marked', 'Frases marcadas'),
  labels: tr('Labels used', 'Etiquetas usadas'),
  findings: tr('Findings', 'Hallazgos'),
  against: tr('Phrases that do not fit', 'Frases que no calzan'),
  question: tr('Your question', 'Tu pregunta'),
  'first-question': tr('The first question', 'La primera pregunta'),
  belief: tr('What you believed before', 'Lo que creías antes'),
}

const ORDINAL = [tr('first', 'primer'), tr('second', 'segundo'), tr('third', 'tercer'), tr('fourth', 'cuarto'), tr('fifth', 'quinto')]

/** First version of “How I did the analysis”: only what the project can prove, to be finished by the person. */
export function methodDraft(p: Project): string {
  const has = (key: string) => factText(p, key) !== undefined
  const { interviews } = splitSources(p)
  const out: string[] = []
  const labels = has('labels') ? tr(' with {{labels}}', ' con {{labels}}') : ''
  // Marked is what the project knows; whether all of them were read, only the person does.
  if (interviews.length > 0 && interviews.every((s) => s.selectionIds.length > 0)) out.push(tr(`I worked with {{interviews}} and marked {{phrases}} in them${labels}.`, `Trabajé con {{interviews}} y marqué en ellas {{phrases}}${labels}.`))
  else if (has('marked')) out.push(tr(`I worked with {{interviews}} and marked {{phrases}} in {{marked}}${labels}.`, `Trabajé con {{interviews}} y marqué {{phrases}} en {{marked}}${labels}.`))
  else if (interviews.length) out.push(tr('I worked with {{interviews}}.', 'Trabajé con {{interviews}}.'))
  if (has('others')) out.push(tr('I also used {{others}}.', 'También usé {{others}}.'))
  if (has('belief')) out.push(tr('Before reading I wrote down what I believed: {{belief}}.', 'Antes de leer anoté lo que creía: {{belief}}.'))
  if (has('first-question')) out.push(tr('My first question was {{first-question}} and it ended up being {{question}}.', 'Mi primera pregunta fue {{first-question}} y terminó siendo {{question}}.'))
  const changes = findingsOf(p).flatMap((f, i) =>
    f.versions.length > 1 && ORDINAL[i] ? [tr(`The ${ORDINAL[i]} finding used to say {{before:${f.id}}}.`, `El ${ORDINAL[i]} hallazgo decía antes {{before:${f.id}}}.`)] : [],
  )
  return [out.join(' '), changes.join(' ')].filter(Boolean).join('\n\n')
}

/** The text of the method section: the person's, or the draft while they have not written it. */
export const methodText = (p: Project, part: Extract<Part, { kind: 'method' }>) => (part.note ? part.note.text : methodDraft(p))

// ───────────────────────── phrases ─────────────────────────

/** “Ignacio, English · paragraph 8”. */
export function citation(p: Project, quoteId: string): string {
  const q = p.selections[quoteId]
  const s = q && p.sources[q.sourceId]
  return s ? `${docLabel(s)} · ${quoteWhere(q.anchor, s.text)}` : ''
}
export function phraseText(p: Project, quoteId: string): string {
  const q = p.selections[quoteId]
  return q ? (heard(p, q) || quoteText(p, q)).replace(/\s+/g, ' ').trim() : ''
}
/** What the transcript says in a segment marked on the audio or the video. */
const heard = (p: Project, { anchor: a, sourceId }: Selection): string => (a.kind === 'av' ? (p.sources[sourceId]?.transcripts.map((t) => textBetween(t, a.beginMs, a.endMs)).find(Boolean) ?? '') : '')

/** The phrase in quotation marks; a part of a photo or a segment with no transcript, that has no words, in brackets. */
export function said(p: Project, quoteId: string): string {
  const q = p.selections[quoteId]
  if (!q) return ''
  const text = phraseText(p, quoteId)
  const words = q.anchor.kind === 'text' || q.anchor.kind === 'transcript' || (q.anchor.kind === 'pdf' && !/^(Region|Región) \d+( \(.*\))?$/.test(text)) || (q.anchor.kind === 'av' && !!heard(p, q))
  if (words) return quoted(text)
  const note = q.description?.replace(/\s+/g, ' ').trim()
  return `[${note ? `${text}: ${note}` : text}]`
}

/** Phrases that do not fit and stay out of the text, with the reason given. */
export const leftOut = (fs: Finding[]) => fs.flatMap((f) => f.against.filter((q) => f.reasons[q]?.trim() && !f.placed.some((x) => x.q === q)).map((q) => ({ finding: f, q, reason: f.reasons[q] })))

export type Stand = 'support' | 'against' | 'both' | 'none'
/** What each interview says about a finding. */
export function whoSays(p: Project, f: Finding): { sourceId: string; name: string; stand: Stand }[] {
  const people = peopleOf(p)
  const has = (ids: string[], sid: string) => ids.some((q) => p.selections[q]?.sourceId === sid)
  return splitSources(p).interviews.map((s) => {
    const a = has(f.support, s.id)
    const b = has(f.against, s.id)
    return { sourceId: s.id, name: people.get(s.id) ?? s.name, stand: a && b ? 'both' : a ? 'support' : b ? 'against' : 'none' }
  })
}

// ───────────────────────── Word ─────────────────────────

function runs(p: Project, inline: Inline[]): Run[] {
  return inline.map((x): Run => (x.t === 'note' ? { note: x.text } : x.t === 'fact' ? { text: factText(p, x.key) ?? '' } : { text: x.text, bold: x.b, italic: x.i }))
}

function textBlocks(p: Project, text: string, placed: Placed[] = []): Block[] {
  const ps = parseText(text)
  const out: Block[] = []
  const put = (k: number, last = false) => {
    for (const x of placed) {
      if (last ? x.after < k : x.after !== k) continue
      out.push({ t: 'quote', text: said(p, x.q) }, { t: 'source', text: citation(p, x.q) })
    }
  }
  ps.forEach((x, k) => {
    put(k)
    out.push({ t: x.kind === 'heading' ? 'h2' : x.kind === 'excerpt' ? 'quote' : 'p', runs: runs(p, x.inline) })
  })
  put(ps.length, true)
  return out
}

/** The whole chapter, as it is seen in Write. */
export function chapterDoc(p: Project): Block[] {
  const out: Block[] = [{ t: 'title', text: p.name }]
  const question = factText(p, 'question') && studyOf(p)!.data.versions.at(-1)!.text
  if (question) out.push({ t: 'p', runs: [{ text: question, italic: true }] })
  let n = 0
  for (const part of chapterOf(p)) {
    if (part.kind === 'finding') {
      out.push({ t: 'h1', text: `${++n}. ${part.finding.claim}` }, ...textBlocks(p, part.finding.explanation, part.finding.placed))
    } else {
      const text = part.kind === 'method' ? methodText(p, part) : part.note.text
      if (part.id === METHOD && !text.trim()) continue
      out.push({ t: 'h1', text: part.note?.name ?? tr('How I did the analysis', 'Cómo hice el análisis') }, ...textBlocks(p, text))
    }
  }
  const out2 = leftOut(findingsOf(p))
  if (out2.length) {
    out.push({ t: 'h1', text: annexTitle() })
    for (const x of out2) out.push({ t: 'quote', text: said(p, x.q) }, { t: 'source', text: citation(p, x.q) }, { t: 'p', text: x.reason })
  }
  return out
}
export const annexTitle = () => tr('Annex: phrases that do not fit and were left out', 'Anexo: frases que no calzan y quedaron fuera')
