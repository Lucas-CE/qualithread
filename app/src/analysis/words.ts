// Word frequency: which words come up again and again in the interviews (or in the quotes of a code), without the
// stop words of Spanish or English (each document uses the list of its own language). Words are grouped ignoring
// accents and case, and the most common form is shown.

import { locale } from '../i18n.ts'
import type { Project } from '../qdpx/model.ts'
import { filterQuotes, quoteText } from './query.ts'

export interface WordCount {
  word: string
  n: number
  /** in how many documents it appears */
  docs: number
}

export interface WordOptions {
  /** documents; empty or missing = all */
  sourceIds?: string[]
  /** only the text of the quotes of these codes (with their subcodes); missing = the whole document */
  codeIds?: string[]
  minLength?: number
  /** words the user took out (besides the stop words) */
  exclude?: string[]
  /** also count the stop words */
  keepStopwords?: boolean
}

// Articles, prepositions, pronouns, conjunctions, auxiliaries and filler words common in interviews.
const STOP = `a al algo algun alguna algunas alguno algunos alla alli ante antes aqui asi aun aunque bien cada casi como con contra cual
cuales cualquier cuando cuanto de del desde donde dos e el ella ellas ello ellos en entonces entre era eran eres es esa esas ese eso
esos esta estaba estaban estado estamos estan estar estas este esto estos estoy fue fueron fui ha habia habian haber habia han has hasta
hay he hemos hizo hace hacer hacia la las le les lo los mas me mi mis mismo mucho muy nada ni no nos nosotros o os otra otras otro otros
para pero poco por porque pues que quien quienes se sea ser si sido siempre sin sino sobre solo son soy su sus tambien tan tanto te
tenemos tener tengo ti tiene tienen todo todos toda todas tu tus un una unas uno unos usted ustedes va vamos van ya yo eh ah oh mm mhm
bueno claro osea digamos entonces igual cosa cosas vez veces ahi aca alla cierto tipo onda po pa pos
mientras puede pueden puedo podia podria tenia tenian decir dice dijo hacen hago hacia sea fuera estaria seria
sí si p r e1 e2 entrevistador entrevistadora entrevistado entrevistada`

const STOP_EN = `a an the i me my mine myself you your yours yourself he him his himself she her hers herself it its itself we us our
ours ourselves they them their theirs themselves this that these those who whom whose which what where when why how and or but nor
if then than so because as while until though although of at by for with without about against between into through during before after
above below to from up down in out on off over under again once here there all any both each few more most much many other others some such
no not only own same too very can could will would shall should may might must do does did doing done have has had having be is am are was
were been being just also even still yet now ever never always maybe perhaps else every everything something anything nothing someone
anyone everyone one ones got get gets getting go goes going gone went say says said let like really quite well okay ok yes yeah yep nah
um uh uhm er erm hmm mm mhm oh ah right know mean kind sort thing things stuff lot lots actually basically anyway around
i'm i've i'd i'll you're you've you'd you'll he's he'd he'll she's she'd she'll it's it'd it'll we're we've we'd we'll they're they've
they'd they'll that's that'd that'll there's here's what's who's where's how's let's isn't aren't wasn't weren't don't doesn't didn't
haven't hasn't hadn't can't cannot couldn't won't wouldn't shouldn't mustn't ain't gonna wanna gotta
q r i1 i2 p1 p2 interviewer interviewee participant respondent`

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean))
export const STOPWORDS = words(STOP)
/** Kept apart from the Spanish ones: "son" or "once" are stop words in one language and not in the other. */
export const STOPWORDS_EN = words(STOP_EN)

const TOKEN = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
/** The curly apostrophe counts as the straight one ("don’t" and "don't" are the same word). */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('’', "'")

/** Whether a text is in English rather than Spanish: which language's stop words it has more of. If in doubt, Spanish. */
export function isEnglish(text: string): boolean {
  let en = 0
  let es = 0
  for (const [w] of text.toLowerCase().replaceAll('’', "'").matchAll(TOKEN)) {
    if (STOPWORDS_EN.has(w)) en++
    if (STOPWORDS.has(w)) es++
  }
  return en > es
}

export function wordFrequencies(p: Project, o: WordOptions = {}): WordCount[] {
  const min = o.minLength ?? 3
  const only = o.sourceIds?.length ? new Set(o.sourceIds) : null
  const excluded = new Set((o.exclude ?? []).map(fold))
  // Texts per document: the whole document or only its quotes of the chosen codes.
  const texts = new Map<string, string[]>()
  if (o.codeIds?.length) {
    for (const q of filterQuotes(p, { codeIds: o.codeIds, codeMode: 'any', includeChildren: true })) {
      if (only && !only.has(q.sourceId)) continue
      texts.set(q.sourceId, [...(texts.get(q.sourceId) ?? []), quoteText(p, q)])
    }
  } else {
    for (const id of p.sourceOrder) {
      const t = p.sources[id]?.text
      if (t && (!only || only.has(id))) texts.set(id, [t])
    }
  }
  const counts = new Map<string, { n: number; docs: Set<string>; forms: Map<string, number> }>()
  // Each distinct word is normalized only once (interviews repeat the same words a lot).
  const seen = new Map<string, { key: string; form: string } | null>()
  for (const [src, list] of texts) {
    const stop = isEnglish(p.sources[src]?.text ?? list.join('\n')) ? STOPWORDS_EN : STOPWORDS
    for (const t of list) {
      for (const m of t.matchAll(TOKEN)) {
        const raw = m[0]
        let w = seen.get(raw)
        if (w === undefined) {
          const key = fold(raw)
          const skip = key.length < min || /^\d+$/.test(key) || excluded.has(key)
          seen.set(raw, (w = skip ? null : { key, form: raw.toLowerCase() }))
        }
        if (!w || (!o.keepStopwords && stop.has(w.key))) continue
        let c = counts.get(w.key)
        if (!c) counts.set(w.key, (c = { n: 0, docs: new Set(), forms: new Map() }))
        c.n++
        c.docs.add(src)
        c.forms.set(w.form, (c.forms.get(w.form) ?? 0) + 1)
      }
    }
  }
  return [...counts.values()]
    .map((c) => ({ word: [...c.forms].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], locale))[0][0], n: c.n, docs: c.docs.size }))
    .sort((a, b) => b.n - a.n || a.word.localeCompare(b.word, locale))
}
