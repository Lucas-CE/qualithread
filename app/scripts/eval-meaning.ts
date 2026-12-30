// Usage: node scripts/eval-meaning.ts <file.qdpx> [more files]
// Measures "search by meaning" with a code: for each text quote of a code with 4 or more quotes, that quote is
// hidden, the passages most similar to the code's other quotes are searched, and we see in what place the passage
// (paragraph or sentence) where the hidden quote was ends up. It is compared with a random order.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { env, pipeline } from '@huggingface/transformers'
import { passages, rankByMeaning, type MeaningUnit } from '../src/analysis/meaning.ts'
import { EMBED_MODEL, embedInput } from '../src/ai/models.ts'
import { importRefiQda } from '../src/qdpx/import.ts'

env.cacheDir = process.env.HF_CACHE ?? env.cacheDir
const TOP = 20
const DTYPE = (process.env.DTYPE ?? EMBED_MODEL.dtype) as 'q8' | 'fp16' | 'fp32'
const extractor = await pipeline('feature-extraction', EMBED_MODEL.repo, { dtype: DTYPE })
async function embed(texts: string[]): Promise<Float32Array[]> {
  const out: Float32Array[] = []
  for (let i = 0; i < texts.length; i += 32) {
    const r = await extractor(texts.slice(i, i + 32).map(embedInput), { pooling: 'mean', normalize: true })
    const dim = r.dims[1]
    for (let j = 0; j < r.dims[0]; j++) out.push((r.data as Float32Array).slice(j * dim, (j + 1) * dim))
  }
  return out
}

for (const file of process.argv.slice(2)) {
  const { project: p } = await importRefiQda({ fileName: basename(file), data: readFileSync(file) })
  for (const unit of ['parrafo', 'oracion'] as MeaningUnit[]) {
    const ps = passages(p, unit)
    if (!ps.length) continue
    const pv = await embed(ps.map((x) => x.text))
    // text quotes per code (with their text and the passage that overlaps them the most)
    const byCode = new Map<string, { text: string; passage: number }[]>()
    for (const q of Object.values(p.selections)) {
      const a = q.anchor
      const src = p.sources[q.sourceId]
      if (a.kind !== 'text' || !src?.text) continue
      let best = -1
      let bestOv = 0
      ps.forEach((x, i) => {
        if (x.sourceId !== q.sourceId) return
        const ov = Math.min(a.end, x.end) - Math.max(a.start, x.start)
        if (ov > bestOv) [best, bestOv] = [i, ov]
      })
      if (best < 0) continue
      const text = src.text.slice(a.start, a.end).replace(/\s+/g, ' ').trim()
      for (const c of q.codingIds) {
        const codeId = p.codings[c]?.codeId
        if (!codeId) continue
        if (!byCode.has(codeId)) byCode.set(codeId, [])
        byCode.get(codeId)!.push({ text, passage: best })
      }
    }
    let hits = 0
    let trials = 0
    let codes = 0
    for (const list of byCode.values()) {
      if (list.length < 4) continue
      codes++
      const qv = await embed(list.map((x) => x.text))
      for (let i = 0; i < list.length; i++) {
        const others = qv.filter((_, j) => j !== i)
        // the passages where the other quotes are do not count (they are already coded)
        const known = new Set(list.filter((_, j) => j !== i).map((x) => x.passage))
        const scores = rankByMeaning(others, pv)
        const order = scores.map((s, k) => [s, k] as const).filter(([, k]) => !known.has(k)).sort((a, b) => b[0] - a[0])
        const rank = order.findIndex(([, k]) => k === list[i].passage)
        if (rank < 0) continue
        trials++
        if (rank < TOP) hits++
      }
    }
    const random = Math.min(1, TOP / ps.length)
    console.log(`${basename(file)} · ${unit === 'parrafo' ? 'paragraphs' : 'sentences'}: ${ps.length} passages, ${codes} codes with 4+ quotes, ${trials} trials → the hidden quote lands in the top ${TOP} ${((100 * hits) / Math.max(1, trials)).toFixed(1)}% of the time (at random: ${(100 * random).toFixed(1)}%)`)
  }
}
