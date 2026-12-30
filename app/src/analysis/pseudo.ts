// Pseudonymize: replace real names (people, schools, towns…) with pseudonyms across the whole project.
// This is the pure part: finding candidates and computing the replacements on a text, ignoring accents and case
// and only on whole words. Applying it to the project (with the quotes moved) is in store/pseudo.ts.

import { locale } from '../i18n.ts'
import type { Project } from '../qdpx/model.ts'
import type { TextChange } from '../qdpx/textEdit.ts'
import { foldAligned } from './autocode.ts'

export interface Replacement {
  /** the name as it appears (searched ignoring accents and case) */
  term: string
  /** what replaces it */
  by: string
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Where each name appears in the text, as sorted, non-overlapping changes (the longest wins). */
export function replacementChanges(text: string, reps: Replacement[]): TextChange[] {
  const folded = foldAligned(text)
  const found: TextChange[] = []
  const list = reps.filter((r) => r.term.trim()).sort((a, b) => b.term.trim().length - a.term.trim().length)
  for (const r of list) {
    const pat = foldAligned(r.term.trim()).split(/\s+/).map(escape).join('\\s+')
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${pat}(?![\\p{L}\\p{N}])`, 'gu')
    for (const m of folded.matchAll(re)) found.push({ start: m.index, end: m.index + m[0].length, insert: r.by })
  }
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  const out: TextChange[] = []
  for (const ch of found) if (!out.length || ch.start >= out[out.length - 1].end) out.push(ch)
  return out
}

/** The text with the names replaced. */
export function pseudonymize(text: string, reps: Replacement[]): string {
  let out = ''
  let at = 0
  for (const ch of replacementChanges(text, reps)) {
    out += text.slice(at, ch.start) + ch.insert
    at = ch.end
  }
  return out + text.slice(at)
}

export interface Candidate {
  term: string
  /** times it appears capitalized in the middle of a sentence (a sign of a proper name) */
  count: number
  /** in how many documents */
  docs: number
}

/** Common words, in Spanish and English, that can be capitalized right before a name ("La Paula", "When Paula", "Mr Smith"). */
const FUNCTION_WORDS = new Set([
  ...['la', 'el', 'los', 'las', 'un', 'una', 'mi', 'mis', 'tu', 'su', 'con', 'y', 'e', 'o', 'pero', 'que', 'en', 'de', 'del', 'a', 'al', 'para', 'por', 'como', 'cuando', 'si', 'no', 'sí', 'también', 'ahí', 'entonces', 'después', 'yo', 'ella', 'él', 'ese', 'esa', 'este', 'esta', 'tía', 'tío', 'don', 'doña', 'señora', 'señor', 'profe', 'profesora', 'profesor'],
  ...'the an my our your his her their its with and or but that this these those in on at of from to for by as when while if because so then also there after before she he we they you it who what where how not yes aunt uncle mr mrs ms miss dr prof st teacher professor principal'.split(' '),
])
/** Capitalized words that are almost never names even in the middle of a sentence. English also capitalizes days, months and languages. */
const NOT_NAMES = new Set([
  ...['yo', 'usted', 'ustedes', 'dios', 'ok', 'tv', 'p', 'r', 'e', 'i'],
  ...'god mom dad monday tuesday wednesday thursday friday saturday sunday january february march july september october november december christmas easter english spanish'.split(' '),
  ...'mondays tuesdays wednesdays thursdays fridays saturdays sundays'.split(' '),
  // Who speaks, when the transcript gives the role and not the name.
  ...'entrevista entrevistador entrevistadora entrevistado entrevistada moderador moderadora participante pregunta respuesta investigador investigadora hablante nota'.split(' '),
  ...'interview interviewer interviewee moderator participant question answer researcher speaker respondent note'.split(' '),
])
/** "Mr. ", "Dr. ", "St. ": that period does not end a sentence. */
const TITLE = /(?<!\p{L})(?:mr|mrs|ms|dr|prof|st)\.\s+$/iu
/** The name of who speaks, at the start of a line: "Rosa: …". */
const SPEAKER = /^\s*[:：]/
/** Also "McDonald", "O'Brien" and "University of Chile". */
const CAP = /(?<![\p{L}\p{N}])(?:O['’]|Ma?c)?\p{Lu}\p{Ll}+(?:[^\S\n]+(?:(?:de|del|de la|de los|las|los|la|of|of the)[^\S\n]+)?(?:O['’]|Ma?c)?\p{Lu}\p{Ll}+)*/gu

/**
 * Possible names: words (or runs like "Ana María", "San Bernardo") that are capitalized, are not at the start of a
 * sentence (unless they say who speaks, as in "Rosa: …") and almost never appear in lowercase. It is an aid: the researcher decides.
 */
export function nameCandidates(p: Project): Candidate[] {
  const texts: { sourceId: string; text: string; title?: boolean }[] = []
  for (const id of p.sourceOrder) {
    const s = p.sources[id]
    // Titles ("Interview 01 — Carolina, Language Arts") often hold the name of the person speaking.
    if (s?.name) texts.push({ sourceId: id, text: s.name, title: true })
    if (s?.text) texts.push({ sourceId: id, text: s.text })
    for (const t of s?.transcripts ?? []) if (t.text) texts.push({ sourceId: id, text: t.text })
  }
  const mid = new Map<string, { count: number; docs: Set<string> }>()
  const lower = new Map<string, number>()
  for (const { sourceId, text, title } of texts) {
    for (const m of text.matchAll(CAP)) {
      let words = m[0].split(/\s+/)
      // "La Paula", "With Pedro": the first is a common word with a capital; what follows is in the middle of the sentence.
      const lead = FUNCTION_WORDS.has(words[0].toLowerCase())
      if (lead) words = words.slice(1)
      if (!words.length || (words.length === 1 && FUNCTION_WORDS.has(words[0].toLowerCase()))) continue
      const before = text.slice(Math.max(0, m.index - 4), m.index).replace(/["'«“¿¡(\s]+$/, '')
      const atStart = !lead && !TITLE.test(text.slice(Math.max(0, m.index - 8), m.index)) && (title ? m.index === 0 : before === '' || /[.!?:;\n—–-]$/.test(before))
      const speaks = !title && SPEAKER.test(text.slice(m.index + m[0].length, m.index + m[0].length + 3)) && /(^|\n)\s*$/.test(text.slice(Math.max(0, m.index - 4), m.index))
      if (atStart && !speaks) continue
      const term = words.join(' ')
      if (NOT_NAMES.has(term.toLowerCase())) continue
      const e = mid.get(term) ?? { count: 0, docs: new Set<string>() }
      e.count++
      e.docs.add(sourceId)
      mid.set(term, e)
    }
    for (const w of text.match(/(?<![\p{L}\p{N}])\p{Ll}+(?![\p{L}\p{N}])/gu) ?? []) lower.set(w, (lower.get(w) ?? 0) + 1)
  }
  const out: Candidate[] = []
  for (const [term, e] of mid) {
    // A word used a lot in lowercase is a common word with an occasional capital ("Lenguaje", "State").
    if (!term.includes(' ') && (lower.get(term.toLowerCase()) ?? 0) > e.count) continue
    out.push({ term, count: e.count, docs: e.docs.size })
  }
  return out.sort((a, b) => b.count - a.count || a.term.localeCompare(b.term, locale))
}
