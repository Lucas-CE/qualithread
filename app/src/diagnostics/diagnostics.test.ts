import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { newProject, type Project } from '../qdpx/model.ts'
import { consoleArgs, MAX_ENTRIES, pushEntry, toEntry, type ErrorEntry } from './errorLog.ts'
import { describeBrowser, formatReport, projectCounts, type Environment } from './report.ts'
import { APP_PHRASES, projectSecrets, scrubMessage, scrubStack } from './scrub.ts'

const ORIGIN = 'https://analisis.example.app'

// A small project with texts that cannot appear in any report.
function tinyProject(): Project {
  const p = newProject('Tesis Zorzal Pehuén')
  p.description = 'Estudio sobre la añoranza de los fareros australes'
  p.users = { u1: { id: 'u1', name: 'Rosalía Quintral' } }
  p.codes = {
    c1: { id: 'c1', name: 'Nostalgia lunar', isCodable: true, childIds: [], noteIds: [], description: 'Cuando hablan del faro apagado' },
    c2: { id: 'c2', name: 'faroleros', isCodable: true, childIds: [], noteIds: [] },
  }
  p.rootCodeIds = ['c1', 'c2']
  const text = 'Yo cuidaba la linterna cada noche y la marea me hablaba bajito. Nunca olvidé el olor del kerosene en invierno.'
  p.sources = {
    s1: {
      id: 's1',
      kind: 'text',
      name: 'Entrevista Faro Cucao',
      text,
      textFile: { declaredPath: 'internal://Entrevista_faro_cucao.txt', scheme: 'internal', status: 'ok' },
      transcripts: [],
      selectionIds: ['q1'],
      noteIds: [],
      variableValues: [{ variableId: 'v1', value: 'Chiloé insular' }],
    },
    s2: { id: 's2', kind: 'pdf', name: 'Bitácora del farero', transcripts: [], selectionIds: [], noteIds: [], variableValues: [] },
  }
  p.sourceOrder = ['s1', 's2']
  p.selections = {
    q1: { id: 'q1', sourceId: 's1', name: 'la marea me hablaba bajito', anchor: { kind: 'text', start: 37, end: 63 }, codingIds: ['k1'], noteIds: [] },
  }
  p.codings = { k1: { id: 'k1', codeId: 'c1', selectionId: 'q1' } }
  p.notes = { n1: { id: 'n1', name: 'Memo de las mareas', text: 'Parece que el mar ordena la memoria de los guardianes', targetIds: [] } }
  p.sets = { g1: { id: 'g1', name: 'Fareros del sur', codeIds: [], sourceIds: ['s1'], noteIds: [] } }
  p.variables = { v1: { id: 'v1', name: 'Isla de origen', type: 'Text' } }
  return p
}

/** The same in English: the interviews can be in either language. */
function tinyEnglishProject(): Project {
  const p = newProject('Thesis Heron Blackwater')
  p.description = 'A study of the longing of northern lighthouse keepers'
  p.users = { u1: { id: 'u1', name: 'Rosalind Quill' } }
  p.codes = {
    c1: { id: 'c1', name: 'Lunar nostalgia', isCodable: true, childIds: [], noteIds: [], description: 'When they talk about the dark lighthouse' },
    c2: { id: 'c2', name: 'lamplighters', isCodable: true, childIds: [], noteIds: [] },
  }
  p.rootCodeIds = ['c1', 'c2']
  const text = "I looked after the lantern every night and the tide spoke to me softly. I never forgot my mother's kerosene stove in winter."
  p.sources = {
    s1: {
      id: 's1',
      kind: 'text',
      name: 'Interview Cape Marrow',
      text,
      textFile: { declaredPath: 'internal://Interview_cape_marrow.txt', scheme: 'internal', status: 'ok' },
      transcripts: [],
      selectionIds: ['q1'],
      noteIds: [],
      variableValues: [{ variableId: 'v1', value: 'Outer Hebrides' }],
    },
    s2: { id: 's2', kind: 'pdf', name: "Keeper's logbook", transcripts: [], selectionIds: [], noteIds: [], variableValues: [] },
  }
  p.sourceOrder = ['s1', 's2']
  p.selections = {
    q1: { id: 'q1', sourceId: 's1', name: 'the tide spoke to me softly', anchor: { kind: 'text', start: 43, end: 70 }, codingIds: ['k1'], noteIds: [] },
  }
  p.codings = { k1: { id: 'k1', codeId: 'c1', selectionId: 'q1' } }
  p.notes = { n1: { id: 'n1', name: 'Memo on the tides', text: 'It seems that the sea orders the guardians and what they remember', targetIds: [] } }
  p.sets = { g1: { id: 'g1', name: 'Keepers of the south', codeIds: [], sourceIds: ['s1'], noteIds: [] } }
  p.variables = { v1: { id: 'v1', name: 'Island of origin', type: 'Text' } }
  return p
}

/** Pieces of the project that cannot appear (in lowercase). */
const FORBIDDEN = [
  'zorzal',
  'pehuén',
  'rosalía',
  'quintral',
  'nostalgia',
  'lunar',
  'faroleros',
  'linterna',
  'marea',
  'bajito',
  'kerosene',
  'cucao',
  'entrevista_faro',
  'bitácora del farero',
  'mareas',
  'guardianes',
  'fareros',
  'chiloé',
  'isla de origen',
  'añoranza',
]


const FORBIDDEN_EN = [
  'heron',
  'blackwater',
  'rosalind',
  'quill',
  'nostalgia',
  'lunar',
  'lamplighters',
  'lantern',
  'tide',
  'softly',
  'kerosene',
  'mother',
  'marrow',
  'interview_cape',
  'logbook',
  'guardians',
  'keepers',
  'hebrides',
  'island of origin',
  'longing',
  'lighthouse',
]

const env: Environment = {
  version: 'abc1234',
  buildDate: '2026-12-20T14:02:00.000Z',
  now: new Date(2026, 11, 20, 15, 42, 10),
  timeZone: 'America/Santiago',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  platformVersion: '15.2.0',
  browserVersion: '143.0.7499.40',
  screen: { width: 1512, height: 982, dpr: 2 },
  viewport: { width: 1400, height: 860 },
  language: 'es-CL, es',
  standalone: true,
  online: true,
  persisted: true,
  usage: 12_345_678,
  quota: 150_000_000_000,
  opfs: true,
  webgpu: 'sí',
  cores: 8,
  memory: 8,
}

describe('scrubMessage', () => {
  it('removes text in quotation marks and keeps code identifiers', () => {
    expect(scrubMessage('La cita «la marea me hablaba bajito» no calza')).not.toMatch(/marea/)
    expect(scrubMessage('Valor "Juan Pérez" inválido')).not.toMatch(/Juan|Pérez/)
    expect(scrubMessage('Ana dijo “me siento sola”')).not.toMatch(/sola/)
    expect(scrubMessage("Cannot read properties of undefined (reading 'name')")).toBe("Cannot read properties of undefined (reading 'name')")
    expect(scrubMessage("Failed to execute 'getFileHandle' on 'FileSystemDirectoryHandle': A requested file or directory could not be found.")).toBe(
      "Failed to execute 'getFileHandle' on 'FileSystemDirectoryHandle': A requested file or directory could not be found.",
    )
    expect(scrubMessage("Código 'Nostalgia lunar' repetido")).not.toMatch(/Nostalgia|lunar/)
    // The same in English
    expect(scrubMessage('The quote “the tide spoke to me softly” does not match')).not.toMatch(/tide|softly/)
    expect(scrubMessage('Value "John Perry" invalid')).not.toMatch(/John|Perry/)
    expect(scrubMessage("Code 'Lunar nostalgia' repeated")).not.toMatch(/Lunar|nostalgia/)
    expect(scrubMessage("Bad value 'my mother's illness' here")).not.toMatch(/mother|illness/)
    expect(scrubMessage('Bad value ‘my mother’s illness’ here')).not.toMatch(/mother|illness/)
  })

  it('removes Spanish sentences and proper names', () => {
    const out = scrubMessage('Error al procesar: yo cuidaba la linterna cada noche y la marea me hablaba')
    expect(out).not.toMatch(/linterna|marea|cuidaba/)
    expect(out).toContain('[text]')
    expect(scrubMessage('falló con la docente Ana Morales del colegio')).not.toMatch(/Ana|Morales/)
    expect(scrubMessage('No hay: Escuela Los Aromos')).not.toMatch(/Aromos|Escuela/)
  })

  it('removes English sentences and proper names just the same', () => {
    for (const m of [
      'Processing error: I looked after the lantern every night and the tide spoke to me',
      'Error: she was not allowed to see the lantern without permission',
      'the tide could not be read from the lantern',
      'Failed to load: my mother died and I could not open the lantern',
      'we found the lantern at the end of the tide',
    ]) {
      const out = scrubMessage(m)
      expect(out, m).not.toMatch(/lantern|tide|looked|mother|allowed/)
      expect(out, m).toContain('[text]')
    }
    expect(scrubMessage('failed with teacher Anna Morris')).not.toMatch(/Anna|Morris/)
    expect(scrubMessage('failed for Anna')).not.toMatch(/Anna/)
    expect(scrubMessage("it was Sean O'Brien")).not.toMatch(/Sean|Brien/)
    expect(scrubMessage('it was Ronald McDonald')).not.toMatch(/Ronald|Donald/)
    expect(scrubMessage('Missing: Green Meadows School')).not.toMatch(/Green|Meadows|School/)
  })

  it('removes file names and paths', () => {
    const out = scrubMessage('No se pudo leer Entrevista Ana 3.docx (página 2)')
    expect(out).not.toMatch(/Entrevista|Ana|docx/)
    expect(out).toContain('No se pudo leer')
    expect(out).toContain('[file]')
    expect(scrubMessage('falta /Users/rosalia/Documentos/tesis/faro.pdf')).not.toMatch(/rosalia|faro|tesis/)
    expect(scrubMessage('archivo entrevista_faro_cucao.TXT dañado')).not.toMatch(/faro|cucao/i)
    expect(scrubMessage('No calza en Entrevista 01 — Carolina, docente rural.docx')).not.toMatch(/Carolina|rural/)
    // The same in English
    const en = scrubMessage('The file could not be read: Interview Anna 3.docx (page 2)')
    expect(en).not.toMatch(/Interview|Anna|docx/)
    expect(en).toContain('The file could not be read')
    expect(en).toContain('[file]')
    expect(scrubMessage('missing C:\\Users\\rosalind\\Documents\\thesis\\lighthouse.pdf')).not.toMatch(/rosalind|lighthouse|thesis/)
    expect(scrubMessage('damaged file interview_cape_marrow.TXT')).not.toMatch(/cape|marrow/i)
    expect(scrubMessage('No match in Interview 01 — Carolina, rural teacher.docx')).not.toMatch(/Carolina|rural/)
  })

  it("keeps the fixed parts of the app's messages and the technical messages", () => {
    for (const ph of APP_PHRASES) expect(scrubMessage(ph)).toBe(ph)
    expect(scrubMessage('No reconozco el formato. Sube un archivo .qdpx (o un .qde / .qdc de REFI-QDA).')).toBe(
      'No reconozco el formato. Sube un archivo .qdpx (o un .qde / .qdc de REFI-QDA).',
    )
    expect(scrubMessage('No se pudo importar el archivo: El archivo parece un ZIP, pero está dañado o incompleto.')).toBe(
      'No se pudo importar el archivo: El archivo parece un ZIP, pero está dañado o incompleto.',
    )
    expect(scrubMessage('QuotaExceededError: The quota has been exceeded.')).toBe('QuotaExceededError: The quota has been exceeded.')
    expect(scrubMessage('Maximum call stack size exceeded')).toBe('Maximum call stack size exceeded')
    expect(scrubMessage('SQLITE_CONSTRAINT_FOREIGNKEY: sqlite3 result code 787: FOREIGN KEY constraint failed')).toBe(
      'SQLITE_CONSTRAINT_FOREIGNKEY: sqlite3 result code 787: FOREIGN KEY constraint failed',
    )
    for (const m of [
      "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node.",
      "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node.",
      'The file could not be imported: The file looks like a ZIP, but it is damaged or incomplete.',
      'Access Handles cannot be created if there is another open Access Handle or Writable stream associated with the same file.',
      'The user aborted a request.',
      'NetworkError when attempting to fetch resource.',
      'Unexpected end of JSON input',
      "Cannot access 'x' before initialization",
    ])
      expect(scrubMessage(m)).toBe(m)
  })

  it("leaves the app's URLs as a path and removes the others", () => {
    const out = scrubMessage(`Failed to fetch dynamically imported module: ${ORIGIN}/assets/PdfView-Ab12.js`, { origin: ORIGIN })
    expect(out).toBe('Failed to fetch dynamically imported module: assets/PdfView-Ab12.js')
    expect(scrubMessage('cargando https://drive.example.com/u/rosalia/faro', { origin: ORIGIN })).not.toMatch(/rosalia|drive/)
    expect(scrubMessage('escribir a rosalia.quintral@uchile.cl')).not.toMatch(/rosalia|uchile/)
  })

  it('with the project open, removes its names and pieces of its text even without quotation marks', () => {
    const secrets = projectSecrets(tinyProject())
    const msgs = [
      'No se encontró faroleros en el índice',
      'Código Nostalgia lunar sin citas',
      'Cannot find selection for olor del kerosene',
      'documento Bitácora del farero sin texto',
      'variable Isla de origen vacía',
    ]
    for (const m of msgs) {
      const out = scrubMessage(m, { secrets }).toLowerCase()
      for (const f of FORBIDDEN) expect(out, `«${m}» → «${out}»`).not.toContain(f)
    }
    const secretsEn = projectSecrets(tinyEnglishProject())
    for (const m of [
      'lamplighters was not found in the index',
      'Code Lunar nostalgia without quotes',
      'Cannot find selection for my mother’s kerosene stove',
      "document Keeper's logbook without text",
      'variable Island of origin empty',
      'the tide spoke',
    ]) {
      const out = scrubMessage(m, { secrets: secretsEn }).toLowerCase()
      for (const f of FORBIDDEN_EN) expect(out, `“${m}” → “${out}”`).not.toContain(f)
    }
  })

  it('is stable: cleaning twice gives the same', () => {
    const once = scrubMessage('No se pudo importar el archivo: «Entrevista 4» tiene "texto" raro en Faro Cucao.docx')
    expect(scrubMessage(once)).toBe(once)
    const en = scrubMessage('The file could not be imported: “Interview 4” has a strange "text" in Cape Marrow.docx')
    expect(scrubMessage(en)).toBe(en)
  })

  it('shortens very long messages', () => {
    expect(scrubMessage('x'.repeat(2000)).length).toBeLessThanOrEqual(300)
  })
})

describe('scrubStack', () => {
  it('leaves only the lines of our code, as file:line:column', () => {
    const stack = [
      "TypeError: Cannot read properties of undefined (reading 'name')",
      `    at renderQuote (${ORIGIN}/assets/index-Bx12.js:1:23456)`,
      `    at ${ORIGIN}/assets/index-Bx12.js:1:999`,
      '    at chrome-extension://abcdef/content.js:10:5',
      `    at async Object.load (${ORIGIN}/src/ui/Home.tsx?t=1700000:40:12)`,
    ].join('\n')
    expect(scrubStack(stack, ORIGIN)).toEqual(['renderQuote (assets/index-Bx12.js:1:23456)', '(assets/index-Bx12.js:1:999)', 'Object.load (src/ui/Home.tsx:40:12)'])
    expect(scrubStack(`fn@${ORIGIN}/assets/a.js:3:4\n@${ORIGIN}/assets/a.js:5:6`, ORIGIN)).toEqual(['fn (assets/a.js:3:4)', '(assets/a.js:5:6)'])
    expect(scrubStack(undefined, ORIGIN)).toEqual([])
  })
})

describe('error log', () => {
  const entry = (message: string, at: string, kind: ErrorEntry['kind'] = 'error'): ErrorEntry => ({ at, kind, type: 'Error', message, frames: [], count: 1, load: 'a' })

  it('keeps the last 30, counts repeats in a row and forgets the very old ones', () => {
    let list: ErrorEntry[] = []
    for (let i = 0; i < 40; i++) list = pushEntry(list, entry(`m${i}`, new Date(Date.UTC(2026, 11, 20, 10, i)).toISOString()))
    expect(list).toHaveLength(MAX_ENTRIES)
    expect(list[0].message).toBe('m10')
    list = pushEntry(list, entry('m39', new Date(Date.UTC(2026, 11, 20, 10, 39, 30)).toISOString()))
    expect(list).toHaveLength(MAX_ENTRIES)
    expect(list.at(-1)!.count).toBe(2)
    // A month later: the earlier ones are forgotten.
    list = pushEntry(list, entry('nuevo', new Date(Date.UTC(2027, 0, 25)).toISOString()))
    expect(list.map((e) => e.message)).toEqual(['nuevo'])
  })

  it('turns errors, texts and console.error into clean entries', () => {
    const e = new TypeError('falló en «la marea me hablaba bajito»')
    e.stack = `TypeError: x\n    at f (${ORIGIN}/assets/i.js:1:2)\n    at g (https://otro.sitio/x.js:1:1)`
    const x = toEntry(e, 'error', { origin: ORIGIN, load: 'L1', where: 'Documentos (texto)' })
    expect(x).toMatchObject({ kind: 'error', type: 'TypeError', frames: ['f (assets/i.js:1:2)'], where: 'Documentos (texto)', count: 1, load: 'L1' })
    expect(x.message).not.toMatch(/marea/)
    const r = toEntry(e, 'pantalla', { origin: ORIGIN, load: 'L1', componentStack: `\n    at DocumentView (${ORIGIN}/assets/i.js:9:9)\n    at Explorer (${ORIGIN}/assets/i.js:8:8)` })
    expect(r.frames).toEqual(['f (assets/i.js:1:2)', 'component DocumentView (assets/i.js:9:9)', 'component Explorer (assets/i.js:8:8)'])
    expect(toEntry('No se pudo guardar · recarga la página', 'aviso', { origin: ORIGIN, load: 'L1' }).message).toBe('No se pudo guardar · recarga la página')
    const c = consoleArgs(['Falló %s', new RangeError('fuera de rango'), { secreto: 'Rosalía' }])
    expect(c).toBeInstanceOf(Error)
    expect((c as Error).name).toBe('RangeError')
    expect((c as Error).message).toBe('Falló fuera de rango')
    expect(consoleArgs([{ cita: 'la marea' }, 42])).toBe('42')
  })
})

describe('report', () => {
  it('describes browser and system', () => {
    expect(describeBrowser(env.userAgent, '15.2.0', '143.0.7499.40')).toBe('Chrome 143.0.7499.40 · macOS 15.2')
    expect(describeBrowser(env.userAgent)).toBe('Chrome 143.0.0.0 · macOS 10.15.7')
    expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', '15.0.0')).toBe(
      'Edge 143.0.0.0 · Windows 11',
    )
    expect(describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15')).toBe('Safari 18.2 · macOS 10.15.7')
  })

  it('contains nothing from the project even if the errors carry it, but does have the figures and the note', () => {
    const p = tinyProject()
    const secrets = projectSecrets(p)
    // Errors that carry project contents in every possible way (caught without the project at hand).
    const thrown: unknown[] = [
      new Error('La cita «la marea me hablaba bajito» no calza con Entrevista Faro Cucao'),
      new TypeError("No se pudo exportar: el código 'Nostalgia lunar' choca con faroleros"),
      'No se pudo importar el archivo: Entrevista_faro_cucao.txt',
      'Error en Bitácora del farero: Nunca olvidé el olor del kerosene en invierno',
      'Memo de las mareas: Parece que el mar ordena la memoria de los guardianes',
      'Tesis Zorzal Pehuén no abre (usuario Rosalía Quintral, grupo Fareros del sur, Chiloé insular)',
      'Estudio sobre la añoranza de los fareros australes',
      "Cannot read properties of undefined (reading 'name')",
    ]
    let entries: ErrorEntry[] = []
    thrown.forEach((t, i) => {
      entries = pushEntry(entries, toEntry(t, i % 2 ? 'consola' : 'error', { origin: ORIGIN, load: i < 4 ? 'antes' : 'ahora', now: new Date(2026, 11, 20, 15, i) }))
    })
    const text = formatReport({
      env,
      screen: 'Documentos (texto)',
      counts: projectCounts(p),
      note: 'Estaba codificando y se puso en blanco',
      entries,
      load: 'ahora',
      secrets,
      origin: ORIGIN,
    })
    const lower = text.toLowerCase()
    for (const f of FORBIDDEN) expect(lower, `“${f}” appeared in:\n${text}`).not.toContain(f)
    expect(text).toContain('Version: abc1234')
    expect(text).toContain('Chrome 143.0.7499.40 · macOS 15.2')
    expect(text).toContain('Open project: 2 documents (1 text, 1 PDF) · 1 quote · 2 codes · 1 memo · 1 group · 0 networks · 1 coder')
    expect(text).toContain('Where: Documentos (texto)')
    expect(text).toContain('Estaba codificando y se puso en blanco')
    expect(text).toContain('Errors recorded (8, the most recent first):')
    expect(text).toContain("Message: Cannot read properties of undefined (reading 'name')")
    expect(text).toContain('before reloading')
    expect(text).toContain('No se pudo importar el archivo')
    expect(text).toContain('uses 12.3 MB of 150 GB')
  })

  it('with an English project, contains nothing from it either', () => {
    const p = tinyEnglishProject()
    const thrown: unknown[] = [
      new Error('The quote “the tide spoke to me softly” does not match Interview Cape Marrow'),
      new TypeError("Could not export: the code 'Lunar nostalgia' clashes with lamplighters"),
      'The file could not be imported: Interview_cape_marrow.txt',
      "Error in Keeper's logbook: I never forgot my mother's kerosene stove in winter",
      'Memo on the tides: It seems that the sea orders the guardians and what they remember',
      'Thesis Heron Blackwater does not open (user Rosalind Quill, group Keepers of the south, Outer Hebrides)',
      'A study of the longing of northern lighthouse keepers',
      "Cannot read properties of undefined (reading 'name')",
    ]
    let entries: ErrorEntry[] = []
    thrown.forEach((t, i) => {
      entries = pushEntry(entries, toEntry(t, i % 2 ? 'consola' : 'error', { origin: ORIGIN, load: 'now', now: new Date(2026, 11, 20, 15, i) }))
    })
    const report = { env, screen: 'Documents (text)', counts: projectCounts(p), note: '', entries, load: 'now', origin: ORIGIN }
    const text = formatReport({ ...report, secrets: projectSecrets(p) })
    for (const f of FORBIDDEN_EN) expect(text.toLowerCase(), `“${f}” appeared in:\n${text}`).not.toContain(f)
    expect(text).toContain('PROBLEM REPORT · Qualithread')
    expect(text).toContain('Date: 2026-12-20 15:42:10')
    expect(text).toContain('The file could not be imported')
    expect(text).toContain("Message: Cannot read properties of undefined (reading 'name')")
    // The sentences and what is in quotation marks are already out of the log itself, before the project is at hand.
    const log = entries.map((e) => e.message).join('\n')
    expect(log).not.toMatch(/tide spoke|softly|nostalgia|cape_marrow|kerosene|mother|guardians|Rosalind|Quill|longing|lighthouse/)
  })

  it('says so when there are no errors and no project', () => {
    const text = formatReport({ env, screen: 'Home', note: '', entries: [], load: 'x' })
    expect(text).toContain('Open project: none')
    expect(text).toContain('(no comment)')
    expect(text).toContain('Errors recorded: none')
  })
})

describe('messages of the app', () => {
  // The error messages written in the code must survive the cleaning (if not, the report says nothing), in both
  // languages: those of new …Error(…), setError(…) and the states { …: 'error', message: … }, up to their first variable.
  it('keeps every fixed error message in the code', () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const full = join(dir, f)
        if (statSync(full).isDirectory()) walk(full)
        else if (/\.tsx?$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('testkit.ts')) files.push(full)
      }
    }
    walk(join(import.meta.dirname, '..'))
    const text = String.raw`(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\x60(?:\\.|[^\x60\\])*\x60)`
    const patterns = [String.raw`new \w*Error\(`, String.raw`setError\(`, String.raw`'error',\s*(?:msg|message):[^'"\x60}]*?`].map(
      (start) => new RegExp(String.raw`${start}\s*(?:tr\(\s*(${text}),\s*(${text})|(${text}))`, 'g'),
    )
    const messages = new Set<string>()
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      for (const re of patterns)
        for (const m of src.matchAll(re))
          for (const lit of m.slice(1)) if (lit) messages.add(lit.slice(1, -1).replace(/\\(.)/g, '$1').split('${')[0].replace(/[\s:(«“"<]+$/, ''))
    }
    messages.delete('')
    expect(messages.size).toBeGreaterThan(20)
    expect([...messages].some((m) => m.startsWith('The file could not be read'))).toBe(true)
    for (const m of messages) {
      const out = scrubMessage(m)
      expect(out, `«${m}» → «${out}»: add it to APP_PHRASES`).not.toMatch(/\[text\]|\[name\]|\[file\]/)
    }
  })
})
