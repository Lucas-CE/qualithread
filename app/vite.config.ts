import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Development only: serves the test files at /__fixtures/ to open them with one click.
// test-fixtures/ are ours; ../fixtures-externos/ are real exports that were downloaded (not versioned).
function fixtures(): Plugin {
  const dirs = [resolve(import.meta.dirname, 'test-fixtures'), resolve(import.meta.dirname, '../fixtures-externos')]
  const all = () =>
    dirs
      .filter(existsSync)
      .flatMap((d) => readdirSync(d).filter((f) => /\.(qdpx|qde|qdc)$/i.test(f)).map((f) => ({ name: f, path: join(d, f) })))
  return {
    name: 'fixtures',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__fixtures/', (req, res) => {
        const name = decodeURIComponent((req.url ?? '').replace(/^\//, ''))
        if (name === 'list.json') {
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(all().map((f) => f.name)))
          return
        }
        const hit = all().find((f) => f.name === name)
        if (!hit) {
          res.statusCode = 404
          res.end()
          return
        }
        res.end(readFileSync(hit.path))
      })
    },
  }
}

// pdf.js needs its standard fonts, the CMaps (Chinese, Japanese, Korean), the color profiles and the wasm
// decoders (JPEG 2000 and JBIG2, common in scanned PDFs). They are served at /pdfjs/ and copied to the build.
const PDFJS_DIRS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
function pdfjsAssets(): Plugin {
  const root = resolve(import.meta.dirname, 'node_modules/pdfjs-dist')
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs/', (req, res, next) => {
        const [dir, name, ...rest] = decodeURIComponent((req.url ?? '').split('?')[0]).replace(/^\//, '').split('/')
        const file = join(root, dir ?? '', name ?? '')
        if (!PDFJS_DIRS.includes(dir) || !name || rest.length || name.startsWith('.') || !existsSync(file) || !statSync(file).isFile()) return next()
        if (name.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        res.end(readFileSync(file))
      })
    },
    generateBundle() {
      for (const dir of PDFJS_DIRS)
        for (const name of readdirSync(join(root, dir)))
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(join(root, dir, name)) })
    },
  }
}

// Version shown in "Report a problem": the published commit (Vercel gives it in VERCEL_GIT_COMMIT_SHA),
// otherwise the local git one, and if there is no git either, 'dev'. Plus the build date.
function appVersion(): string {
  const vercel = process.env.VERCEL_GIT_COMMIT_SHA
  if (vercel) return vercel.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { cwd: import.meta.dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev'
  } catch {
    return 'dev'
  }
}

export default defineConfig({
  plugins: [react(), fixtures(), pdfjsAssets()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
  // SQLite in WebAssembly: Vite must not prebundle it (it breaks loading the .wasm); the worker is an ES module.
  optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
  worker: { format: 'es' },
})
