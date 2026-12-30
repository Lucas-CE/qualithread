// Usage: node scripts/benchmark.ts [--qdpx]
// Measures how long the heavy operations take with a project the size of a large thesis
// (70 one-hour interviews, 250 codes, ~7,000 quotes). With --qdpx it also leaves the exported project
// in ../fixtures-externos/ to try it in the browser (test files button).

import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { locale } from '../src/i18n.ts'
import { codebook, codeTable, cooccurrence, filterQuotes } from '../src/analysis/query.ts'
import { exportQdpx } from '../src/qdpx/export.ts'
import { importRefiQda } from '../src/qdpx/import.ts'
import { cmdAddCoding, cmdMergeCodes } from '../src/store/commands.ts'
import { cmdCreateGraph } from '../src/store/network.ts'
import { applyOps, opsToSql } from '../src/store/ops.ts'
import { loadProject, saveProject } from '../src/store/persist.ts'
import { nodeDb } from '../src/store/testkit.ts'
import { LARGE, syntheticProject } from './synthetic.ts'

const rows: [string, number][] = []
async function time<T>(what: string, f: () => T | Promise<T>): Promise<T> {
  const t = performance.now()
  const out = await f()
  rows.push([what, performance.now() - t])
  return out
}

const p = await time('generate the project (the person does not do this)', () => syntheticProject(LARGE))
const words = Object.values(p.sources).reduce((n, s) => n + (s.text?.split(' ').length ?? 0), 0)
console.log(
  `Project: ${p.sourceOrder.length} documents, ${words.toLocaleString(locale)} words, ${Object.keys(p.codes).length} codes, ${Object.keys(p.selections).length} quotes, ${Object.keys(p.codings).length} codings\n`,
)

const db = nodeDb()
await time('save everything in SQLite (on import)', () => saveProject(db, p, 'bench'))
await time('open the project from SQLite', () => loadProject(db))
const codes = Object.values(p.codes).filter((c) => c.isCodable)
const q = Object.values(p.selections)[123]
const add = cmdAddCoding(p, {}, q.id, codes.find((c) => !q.codingIds.some((id) => p.codings[id].codeId === c.id))!.id)!
await time('code a quote (on screen)', () => applyOps(p, add.do))
await time('code a quote (save)', () => db.batch(opsToSql(add.do, add.label)))
const merge = cmdMergeCodes(p, codes[1].id, codes[0].id)!
await time('merge two codes (build the command)', () => cmdMergeCodes(p, codes[1].id, codes[0].id))
await time('merge two codes (on screen)', () => applyOps(p, merge.do))
await time('search quotes: all', () => filterQuotes(p, {}))
await time('search quotes: text "vocación"', () => filterQuotes(p, { text: 'vocación' }))
await time('search quotes: 3 codes, all at once', () => filterQuotes(p, { codeIds: codes.slice(0, 3).map((c) => c.id), codeMode: 'all' }))
await time('table of codes × documents (70 columns)', () => codeTable(p, { by: 'documento' }, { includeChildren: true }))
const zona = Object.values(p.variables)[0]
await time('table of codes × variable Zona', () => codeTable(p, { by: 'variable', variableId: zona.id }, { includeChildren: true }))
await time('co-occurrence 30 × 30 (every cell)', () => {
  const m = cooccurrence(p, codes.slice(0, 30).map((c) => c.id))
  for (let i = 0; i < 30; i++) for (let j = 0; j < 30; j++) m.cell(i, j)
})
await time('codebook', () => codebook(p))
await time('network with 40 codes (create and arrange)', () => cmdCreateGraph(p, 'Red', codes.slice(0, 40).map((c) => c.id)))
const out = await time('export .qdpx', () => exportQdpx(p, { has: () => false, read: async () => new Uint8Array() }))
await time('import that .qdpx', () => importRefiQda({ fileName: out.fileName, data: out.bytes }))

const w = Math.max(...rows.map((r) => r[0].length))
for (const [what, ms] of rows) console.log(`${what.padEnd(w)}  ${ms < 10 ? ms.toFixed(1) : Math.round(ms).toLocaleString(locale)} ms`)
console.log(`\n.qdpx: ${(out.bytes.length / 1e6).toFixed(1)} MB`)

if (process.argv.includes('--qdpx')) {
  const file = join(import.meta.dirname, '../../fixtures-externos/sintetico-70-entrevistas.qdpx')
  writeFileSync(file, out.bytes)
  console.log(`Saved in ${file}`)
}
