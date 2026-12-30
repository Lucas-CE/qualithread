// Usage: node scripts/eval-suggest.ts <file.qdpx> [more files]
// Measures the code suggestions leaving out each quote that is already coded (leave-one-out): does one of its real
// codes come first (hit@1) or among the first three (hit@3)? It is compared with always suggesting the most used
// codes. The model is downloaded once (~118 MB) and runs on this computer.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { env, pipeline } from '@huggingface/transformers'
import { examples, suggestCodes, type Labeled } from '../src/analysis/suggest.ts'
import { EMBED_MODEL, embedInput } from '../src/ai/models.ts'
import { importRefiQda } from '../src/qdpx/import.ts'

env.cacheDir = process.env.HF_CACHE ?? env.cacheDir
const MAX = Number(process.env.MAX ?? 1500)
const DTYPE = (process.env.DTYPE ?? EMBED_MODEL.dtype) as 'q8' | 'fp16' | 'fp32'
const extractor = await pipeline('feature-extraction', EMBED_MODEL.repo, { dtype: DTYPE })

for (const file of process.argv.slice(2)) {
  const { project } = await importRefiQda({ fileName: basename(file), data: readFileSync(file) })
  let ex = examples(project)
  if (ex.length > MAX) ex = ex.filter((_, i) => i % Math.ceil(ex.length / MAX) === 0)
  const t0 = performance.now()
  const items: Labeled[] = []
  for (let i = 0; i < ex.length; i += 32) {
    const batch = ex.slice(i, i + 32)
    const out = await extractor(batch.map((e) => embedInput(e.text)), { pooling: 'mean', normalize: true })
    const dim = out.dims[1]
    batch.forEach((e, j) => items.push({ id: e.id, codeIds: e.codeIds, vec: (out.data as Float32Array).slice(j * dim, (j + 1) * dim) }))
  }
  const secs = (performance.now() - t0) / 1000
  const freq = new Map<string, number>()
  for (const e of ex) for (const c of e.codeIds) freq.set(c, (freq.get(c) ?? 0) + 1)
  const codes = new Set(ex.flatMap((e) => e.codeIds))
  console.log(`\n=== ${basename(file)}: ${ex.length} coded quotes, ${codes.size} codes; vectors in ${secs.toFixed(1)} s (${(ex.length / secs).toFixed(0)}/s)`)
  const grid = [
    { k: 5, temperature: 0.02 },
    { k: 12, temperature: 0.02 },
    { k: 12, temperature: 0.05 },
    { k: 25, temperature: 0.02 },
    { k: 25, temperature: 0.01 },
  ]
  for (const g of grid) {
    let h1 = 0
    let h3 = 0
    let empty = 0
    for (const it of items) {
      const s = suggestCodes(it.vec, items, { ...g, top: 3, minScore: 0, excludeIds: new Set([it.id]) })
      if (!s.length) empty++
      const truth = new Set(it.codeIds)
      if (s[0] && truth.has(s[0].codeId)) h1++
      if (s.some((x) => truth.has(x.codeId))) h3++
    }
    console.log(`  k=${g.k} T=${g.temperature}: hit@1 ${pct(h1, items.length)}  hit@3 ${pct(h3, items.length)}  (no suggestion: ${empty})`)
  }
  // Baseline: the three most used codes (not counting the quote itself).
  let b1 = 0
  let b3 = 0
  for (const e of ex) {
    const top = [...freq.entries()].map(([c, n]) => [c, n - (e.codeIds.includes(c) ? 1 : 0)] as const).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c]) => c)
    if (e.codeIds.includes(top[0])) b1++
    if (top.some((c) => e.codeIds.includes(c))) b3++
  }
  console.log(`  baseline (most used): hit@1 ${pct(b1, ex.length)}  hit@3 ${pct(b3, ex.length)}`)
}

function pct(a: number, n: number) {
  return `${((100 * a) / n).toFixed(1)}%`
}
