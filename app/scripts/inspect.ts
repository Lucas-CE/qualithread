// Usage: node scripts/inspect.ts <file.qdpx> [more files]
// Imports each file and shows the import report.
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { importRefiQda } from '../src/qdpx/import.ts'

for (const file of process.argv.slice(2)) {
  const { project } = await importRefiQda({ fileName: basename(file), data: readFileSync(file) })
  const r = project.report
  console.log(`\n=== ${r.fileName}  (${project.origin || 'unknown origin'} → ${r.vendor})`)
  console.log('qde:', r.qdeEntry, '| project:', project.name)
  console.log('counts:', JSON.stringify(r.counts))
  console.log('quote verification:', JSON.stringify(r.verification))
  for (const id of project.sourceOrder) {
    const s = project.sources[id]
    console.log(`  · ${s.kind} "${s.name}" quotes=${s.selectionIds.length} mode=${JSON.stringify(s.offsetMode)} check=${JSON.stringify(s.verification)}`)
  }
  for (const w of r.warnings) console.log(`  [${w.level}] ${w.message}`)
}
