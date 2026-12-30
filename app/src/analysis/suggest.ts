// Suggest codes for a new passage from what is already coded: we look for the most similar quotes (by meaning,
// with vectors from a language model that runs on the computer) and their codes vote.
// Each suggestion brings the quote that supports it, so it can be reviewed before accepting it.

import type { Project } from '../qdpx/model.ts'
import { quoteText } from './query.ts'

/** An already coded quote with the vector of its text (normalized: the dot product is the cosine). */
export interface Labeled {
  id: string
  vec: ArrayLike<number>
  codeIds: string[]
}

export interface Suggestion {
  codeId: string
  /** share of the neighboring quotes' vote that goes to this code (0 to 1) */
  score: number
  /** the quote with this code that is most similar to the passage */
  evidenceId: string
  /** cosine between the passage and that quote */
  similarity: number
}

export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}

export interface SuggestOptions {
  /** how many neighboring quotes vote */
  k?: number
  /** temperature of the vote: the lower it is, the more the most similar quote weighs */
  temperature?: number
  /** how many suggestions to return */
  top?: number
  /** minimum score to suggest */
  minScore?: number
  /** quotes that do not vote (e.g. the very quote being coded) */
  excludeIds?: Set<string>
}

// Chosen by measuring with scripts/eval-suggest.ts on a real ATLAS.ti project (161 quotes, 32 codes).
export const SUGGEST_DEFAULTS = { k: 12, temperature: 0.05, top: 4, minScore: 0.08 }

/** The most similar neighbors vote for their codes, with weight exp((sim − max) / T). */
export function suggestCodes(query: ArrayLike<number>, items: Labeled[], opts: SuggestOptions = {}): Suggestion[] {
  const { k, temperature, top, minScore } = { ...SUGGEST_DEFAULTS, ...opts }
  const near = items
    .filter((it) => it.codeIds.length && !opts.excludeIds?.has(it.id))
    .map((it) => ({ it, sim: dot(query, it.vec) }))
    .sort((a, b) => b.sim - a.sim)
    .slice(0, k)
  if (!near.length) return []
  const max = near[0].sim
  const weights = near.map((n) => Math.exp((n.sim - max) / temperature))
  const total = weights.reduce((a, b) => a + b, 0)
  const byCode = new Map<string, Suggestion>()
  near.forEach((n, i) => {
    for (const codeId of new Set(n.it.codeIds)) {
      const cur = byCode.get(codeId)
      if (cur) cur.score += weights[i] / total
      else byCode.set(codeId, { codeId, score: weights[i] / total, evidenceId: n.it.id, similarity: n.sim })
    }
  })
  return [...byCode.values()]
    .filter((s) => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, top)
}

/**
 * The project's quotes that work as examples: with text and with at least one usable code. Quotes with the same
 * document and the same position are joined into one (NVivo, for example, exports one quote per code).
 */
export function examples(p: Project): { id: string; text: string; codeIds: string[] }[] {
  const byPlace = new Map<string, { id: string; text: string; codeIds: string[] }>()
  for (const q of Object.values(p.selections)) {
    const codeIds = q.codingIds.map((c) => p.codings[c]?.codeId).filter((id): id is string => !!id && !!p.codes[id]?.isCodable)
    if (!codeIds.length) continue
    const text = quoteText(p, q).replace(/\s+/g, ' ').trim()
    if (text.length < 3) continue
    const key = `${q.sourceId}|${JSON.stringify(q.anchor)}`
    const cur = byPlace.get(key)
    if (cur) cur.codeIds = [...new Set([...cur.codeIds, ...codeIds])]
    else byPlace.set(key, { id: q.id, text, codeIds: [...new Set(codeIds)] })
  }
  return [...byPlace.values()]
}
