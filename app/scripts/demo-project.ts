// Usage: node scripts/demo-project.ts
// Saves the example project (src/demo/demoProject.ts) in ../fixtures-externos/demo-bienestar-docente.qdpx
// (a folder that is not versioned), which opens with one click from the development examples.

import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { demoQdpx } from '../src/demo/demoProject.ts'

const file = join(import.meta.dirname, '../../fixtures-externos/demo-bienestar-docente.qdpx')
writeFileSync(file, await demoQdpx(async (f) => new Uint8Array(readFileSync(join(import.meta.dirname, '../public/demo', f)))))
console.log(`example project → ${file}`)
