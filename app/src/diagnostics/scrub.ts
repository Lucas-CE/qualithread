// Cleaning error messages before saving them or showing them in a report: an error can carry pieces of the project
// (a quote in a validation message, the name of a document, a file). Everything that could be content is removed and
// what helps to understand the failure stays: the type of error, the fixed parts of the messages (the app's own, in
// either language, and the browser's technical ones, in English) and the lines of our own code.

import { tr } from '../i18n.ts'
import type { Project } from '../qdpx/model.ts'

/** What replaces each thing removed. */
export const MARK = {
  quoted: tr('“…”', '«…»'),
  file: tr('[file]', '[archivo]'),
  name: tr('[name]', '[nombre]'),
  text: tr('[text]', '[texto]'),
  url: '[url]',
  email: tr('[email]', '[correo]'),
}

/** Maximum length of a message once clean. */
const MAX_MESSAGE = 300

/**
 * Fixed parts of the app's error messages, in both languages (the log can hold errors from before switching). They
 * are kept even though they are sentences. A test checks that every error message written in the code survives the
 * cleaning: if a new one is added, it goes here.
 */
export const APP_PHRASES = [
  // save, open, import
  'Could not save',
  'reload the page',
  'The file could not be imported',
  'The project could not be created',
  'It could not be restored',
  'The file could not be read',
  'Database not open',
  'The database does not contain a project.',
  'Not in the file',
  'The file looks like a ZIP, but it is damaged or incomplete.',
  'The project file (.qde) was not found inside the QDPX. Is it a REFI-QDA export? In ATLAS.ti: Project → Export → REFI-QDA Project.',
  'The format is not recognized. Open a .qdpx file (or a REFI-QDA .qde / .qdc).',
  'is not recognized. You can add .docx, .odt, .txt and .md.',
  'The format',
  'The project XML could not be read',
  'The XML is not a REFI-QDA project',
  'No se pudo guardar',
  'recarga la página',
  'No se pudo importar el archivo',
  'No se pudo crear el proyecto',
  'No se pudo restaurar',
  'No se pudo abrir',
  'No se pudo leer',
  'Base no abierta',
  'La base no contiene un proyecto.',
  'No está en el archivo',
  'El archivo parece un ZIP, pero está dañado o incompleto.',
  'No reconozco el formato. Sube un archivo .qdpx (o un .qde / .qdc de REFI-QDA).',
  'No reconozco el formato',
  'Se aceptan .docx, .odt, .txt y .md.',
  'El XML del proyecto no se pudo leer',
  'El XML no es un proyecto REFI-QDA',
  'documento vacío',
  'No encontré el archivo del proyecto (.qde) dentro del QDPX. ¿Es una exportación REFI-QDA? En ATLAS.ti: Proyecto → Exportar → Proyecto REFI-QDA.',
  // add documents
  'The file is damaged: its content could not be read.',
  'The file is empty.',
  'The file has no text.',
  'Audio and video cannot be added yet: add the transcript as .docx or .txt.',
  'This is an old Word .doc. Open it in Word and use "Save As" → .docx.',
  'Rich text (.rtf) cannot be read yet. Open it in Word or LibreOffice and save it as .docx.',
  'PDFs cannot be added yet. If it is a transcript, add it as .docx or .txt.',
  'This does not look like a Word file (.docx): its content is missing.',
  'This does not look like a LibreOffice document (.odt): its content is missing.',
  'This does not look like a valid',
  '(it could not be opened).',
  'The PDF could not be read',
  'The audio in this file could not be read',
  'The model did not recognize any speech in this audio.',
  'The transcription failed',
  'El archivo está dañado: no se pudo leer su contenido.',
  'El archivo está vacío.',
  'El archivo no tiene texto.',
  'El audio y el video todavía no se pueden agregar: sube la transcripción como .docx o .txt.',
  'Es un .doc antiguo de Word. Ábrelo en Word y usa "Guardar como" → .docx.',
  'Los .rtf todavía no se leen. Ábrelo en Word o LibreOffice y guárdalo como .docx.',
  'Los PDF todavía no se pueden agregar. Si es una transcripción, súbela como .docx o .txt.',
  'No parece un archivo de Word (.docx): falta su contenido.',
  'No parece un documento de LibreOffice (.odt): falta su contenido.',
  'No parece un',
  'válido (no se pudo abrir).',
  'No se pudo leer el PDF',
  'No se pudo leer el audio de este archivo',
  'El modelo no reconoció voz en este audio.',
  'La transcripción falló',
  // export, reports, images, bringing in another coder's work
  'Could not export',
  'Verification found differences, so it was not downloaded',
  'The report could not be created',
  'The image could not be created.',
  'The browser did not allow the image to be drawn.',
  'Could not bring it in',
  'That file is only a codebook (.qdc): it has no quotes or codings from anyone.',
  'Could not copy. Use “Download .txt” and send the file.',
  'Could not fetch',
  'from the example',
  'No se pudo exportar',
  'La verificación encontró diferencias, así que no se descargó',
  'No se pudo generar el informe',
  'No se pudo generar la imagen.',
  'El navegador no permitió dibujar la imagen.',
  'No se pudo traer',
  'Ese archivo es solo un libro de códigos (.qdc): no trae citas ni codificaciones de nadie.',
  'No se pudo copiar. Usa «Descargar .txt» y manda el archivo.',
  // internal
  'Unknown code',
  'Quote not found (or repeated) in',
  'Quote not found in the text of the PDF',
  'comando nulo',
  'no es de texto',
  'no es de transcripción',
  'Cita no encontrada en el texto del PDF',
]

const EXTENSIONS =
  'docx|doc|odt|rtf|txt|md|pdf|png|jpe?g|gif|webp|bmp|tiff?|heic|svg|mp3|wav|m4a|aac|ogg|oga|flac|mp4|m4v|mov|webm|mkv|avi|srt|vtt|qdpx|qde|qdc|xml|xlsx|xls|csv|pptx|zip|json|atlproj|nvp|nvpx|mx[0-9]*'

/** The extensions in any case (.DOCX too). */
const EXT_ANY_CASE = EXTENSIONS.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`)

/**
 * Browser messages kept as they are because they use words that also belong to people ("child", "user", "memory"),
 * which cannot go in the list below.
 */
const BROWSER_PHRASES = [
  'is not a child of this node',
  'out of memory',
  'The user aborted a request.',
  'by the user agent or the platform in the current context, possibly because the user denied permission.',
  'An operation that depends on state cached in an interface object was made but the state had changed since it was read from disk.',
  'database disk image is malformed',
  'Minified React error',
  'for the full message or use the non-minified dev environment for full errors and additional helpful warnings.',
  'Rendered more hooks than during the previous render.',
  'Rendered fewer hooks than expected. This may be caused by an accidental early return statement.',
  'Encountered two children with the same key',
  'ResizeObserver loop completed with undelivered notifications.',
]

// To know whether a stretch is a technical message from the browser or a sentence from the project, which can also be
// in English: it is technical only if all its words are on these two lists (or are code) and at least one is on the
// second. No word that could tell something about a person goes here.
const ENGLISH_GLUE = new Set(
  'the a an of to is are be been being was were could can cannot not no on in at for with without has have this that these from by and or it its as if than only must does do did which when while before after into out any all such more new there another same'.split(' '),
)
const ENGLISH_TECHNICAL = new Set(
  (
    'abort aborted access adapter attempting allocation allowed already argument arguments array assign assignment attempt attribute audio available backend blob boolean bounds buffer cache call callable canvas ' +
    'circular clone cloned close closed closing code column component components connection constant constraint constructor context converting could create created creating css data database decode decoded ' +
    'decoding defined delete deleted denied device directory document duplicate dynamically element elements empty encode encoded encoding end entry error errors event exceeded exception execute executed exist ' +
    'exists expected export expression failed fail fetch file files flags foreign format found function gpu handle handler handles header headers hook hooks html image import imported importing index initialization ' +
    'initialize initialized input inserted instance internal invalid iterable iterator json key keys length lexical line load loaded loading locked maximum method minimum missing modification modified module ' +
    'modules network node null number object objects offset onto open opened opening operation origin overflow parameter parameters parse pdf permission persistent position preload primary promise ' +
    'properties property provided quota range read reading readonly regular rejected removed render rendered rendering request requested requests required resolved resource response result script scripts server ' +
    'session setting shader signal size source sqlite stack state status storage stored stream string structure supported symbol syntax table timed timeout token tokens transaction type types unable unavailable uncaught ' +
    'writable associated undefined underlying unexpected unhandled unique unknown unsupported unterminated update url valid value values variable version video wasm webgpu worker write writing written xml zip'
  ).split(' '),
)

/** Lowercase without accents (to compare). */
export function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}

// The app's fixed parts, as expressions (in any case), the longest first.
const PHRASE_RES = [...APP_PHRASES, ...BROWSER_PHRASES]
  .sort((a, b) => b.length - a.length)
  .map((ph) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(ph)}(?![\\p{L}\\p{N}])`, 'giu'))

/** Technical proper names that can come in a browser message and belong to nobody. */
const TECH = new Set(
  'React Chrome Safari Firefox Edge Vite Worker Promise Blob Array Object Function Map Set Symbol Node Document Window Element Response Request File Range Selection Event Error Uint Int Float Date String Number Boolean Script Module Storage Database Transaction Cache Navigator Atomics Proxy Reflect Intl Math Audio Video Image Canvas Context Path Text Clipboard Permissions Notification Crypto Performance History Location Screen Navigation Headers Body Stream Writable Readable Access Handle Handles Directory Entry'.split(
    ' ',
  ),
)

/** What comes from the open project and cannot appear in a report. */
export interface ProjectSecrets {
  /** names (documents, codes, memos, groups, networks, people, variables, files, the project), the long ones first */
  names: string[]
  /** all the text of the project in lowercase, without accents and with single spaces, to look for pieces of sentences */
  text: string
}

const secretsCache = new WeakMap<Project, ProjectSecrets>()

/** Gathers the names and the text of the project (remembered per project: the project is immutable). */
export function projectSecrets(p: Project): ProjectSecrets {
  const hit = secretsCache.get(p)
  if (hit) return hit
  const names = new Set<string>()
  const add = (s?: string) => {
    const t = s?.trim()
    if (t && t.length >= 3) names.add(t)
  }
  const texts: string[] = []
  const addText = (s?: string) => {
    if (s) texts.push(s)
  }
  add(p.name)
  addText(p.description)
  for (const u of Object.values(p.users)) add(u.name)
  for (const c of Object.values(p.codes)) {
    add(c.name)
    addText(c.description)
  }
  for (const s of Object.values(p.sources)) {
    add(s.name)
    addText(s.description)
    addText(s.text)
    for (const f of [s.textFile, s.richFile, s.mediaFile]) {
      const base = f?.declaredPath.split(/[\\/]/).pop()
      add(base)
      add(base?.replace(/\.[^.]+$/, ''))
    }
    for (const t of s.transcripts) {
      add(t.name)
      addText(t.text)
    }
    for (const v of s.variableValues) if (typeof v.value === 'string') add(v.value)
  }
  for (const q of Object.values(p.selections)) {
    add(q.name)
    addText(q.name)
    addText(q.description)
  }
  for (const n of Object.values(p.notes)) {
    add(n.name)
    addText(n.text)
    addText(n.description)
  }
  for (const g of Object.values(p.sets)) add(g.name)
  for (const g of Object.values(p.graphs)) add(g.name)
  for (const l of Object.values(p.links)) add(l.name)
  for (const v of Object.values(p.variables)) add(v.name)
  for (const c of Object.values(p.cases)) add(c.name)
  const out: ProjectSecrets = {
    names: [...names].sort((a, b) => b.length - a.length),
    text: ` ${texts.map((t) => fold(t).replace(/[^\p{L}\p{N}]+/gu, ' ')).join(' ')} `,
  }
  secretsCache.set(p, out)
  return out
}

/** Escapes a text to use it inside a regular expression. */
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Is it a code identifier (a property, a function, a class) and not a person's word? */
function looksLikeIdentifier(s: string): boolean {
  if (!/^[A-Za-z_$][\w$.-]*$/.test(s) || s.length > 40) return false
  // camelCase, acronyms (IDBDatabase), snake_case, with a dot or digits: code; a single lowercase word (a property);
  // or a known technical name (Clipboard).
  return /[a-z][A-Z]|[A-Z]{2}|[_$.\d-]/.test(s) || /^[a-z]+$/.test(s) || TECH.has(s)
}

/**
 * Cleans an error message. `origin` is the app's origin (its URLs stay as a path); `secrets`, the contents of the
 * open project (removed wherever they appear).
 */
export function scrubMessage(message: string, opts: { origin?: string; secrets?: ProjectSecrets } = {}): string {
  // What is protected from the following rules stays as \uE000n\uE001 and is put back at the end.
  const kept: string[] = []
  const keep = (s: string) => `\uE000${kept.push(s) - 1}\uE001`
  let s = message.replace(/\r\n?/g, '\n')

  // 0. First the contents of the open project: its names (documents, codes, memos…), wherever they appear.
  for (const name of opts.secrets?.names ?? []) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, 'giu')
    s = s.replace(re, () => keep(MARK.name))
  }

  // 1. The fixed parts of the app's messages are kept as they are.
  for (const re of PHRASE_RES) s = s.replace(re, (m) => keep(m))

  // 2. URLs: ours stay as a path (useful: "assets/index-abc.js"), the others go.
  s = s.replace(/\b(?:https?|blob|file|chrome-extension):\/\/[^\s)"'«»]+/g, (url) => {
    const raw = url.replace(/^blob:/, '')
    if (opts.origin && raw.startsWith(opts.origin) && !url.startsWith('blob:')) return keep(raw.slice(opts.origin.length).replace(/^\//, '').replace(/\?.*$/, ''))
    return keep(MARK.url)
  })
  s = s.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, () => keep(MARK.email))

  // 3. Text in quotation marks: out, except code identifiers in single quotes or backticks ("reading 'name'",
  //    "on 'FileSystemDirectoryHandle'"). An apostrophe inside a word does not close them ('my mother's illness').
  s = s.replace(/«[^»]*»?|“[^”]*”?|"[^"\n]*"/g, () => keep(MARK.quoted))
  s = s.replace(/(^|[^\p{L}\p{N}])(['‘`])((?:[^'’`\n]|(?<=\p{L})['’](?=\p{L}))*)(['’`])(?![\p{L}\p{N}])/gu, (_m, pre: string, _o, inner: string) =>
    pre + (looksLikeIdentifier(inner) ? keep(`'${inner}'`) : keep(MARK.quoted)),
  )

  // 4. File names, with up to 4 words before ("Interview 01 — Carolina, rural teacher.docx"); the app's fixed parts
  //    are already protected, so it does not eat them.
  const part = '[^\\s\\uE000\\uE001:;,()/\\\\]'
  const fileRe = new RegExp(`(?:${part}+,? ){0,4}${part}+\\.(?:${EXT_ANY_CASE})(?![\\p{L}\\p{N}])`, 'gu')
  s = s.replace(fileRe, () => keep(MARK.file))
  // File paths on the computer.
  s = s.replace(/(?:[A-Za-z]:)?(?:[\\/][^\s\\/\uE000\uE001]+){2,}/g, () => keep(MARK.file))

  // 5. By stretches (separated by ": ", ". ", ";", parentheses, line breaks…): the app's fixed parts are kept; the
  //    rest goes through the rules for names and sentences.
  s = s
    .split(/(\n|:\s|\.\s|;\s|\s·\s|\s—\s|\s-\s|[()[\]])/)
    .map((part, i) => (i % 2 ? part : scrubSegment(part, opts.secrets)))
    .join('')

  // Put back what was protected, join repeated marks and shorten.
  s = s.replace(/\uE000(\d+)\uE001/g, (_m, n: string) => kept[Number(n)])
  for (const m of Object.values(MARK)) s = s.replace(new RegExp(`(?:${escapeRe(m)}[\\s,]*){2,}`, 'g'), `${m} `)
  s = s.replace(/[ \t]+/g, ' ').replace(/ +([,.:;)])(?=\s|$)/g, '$1').trim()
  return s.length > MAX_MESSAGE ? `${s.slice(0, MAX_MESSAGE - 1)}…` : s
}

/** "Ana", "Jean-Luc", "McDonald", "LaToya". */
const PROPER_NAME = /^(?:(?:Mc|Mac|De|Di|Du|La|Le|Van|Von)(?=\p{Lu}))?\p{Lu}\p{Ll}+(?:-\p{Lu}\p{Ll}+)*$/u

/** A stretch of a message (without separators). */
function scrubSegment(seg: string, secrets?: ProjectSecrets): string {
  if (!seg.trim()) return seg
  const lead = seg.match(/^\s*/)![0]
  const body = seg.slice(lead.length)
  const wordsOf = (t: string) => (t.replace(/\uE000\d+\uE001/g, ' ').replaceAll(MARK.name, ' ').match(/\p{L}+/gu) ?? []).map(fold)

  // Technical English (a browser message)? There, capital letters are not names ("Access Handles cannot be created").
  // The mere presence of English words is not enough: the interviews can be in English too.
  const tokens = body.replace(/\uE000\d+\uE001/g, ' ').replaceAll(MARK.name, ' ').match(/[\p{L}\p{N}_$.-]+/gu) ?? []
  const isCode = (t: string) => /[a-z][A-Z]|[_$]|\p{L}\.\p{L}/u.test(t) || /^[a-z]$/.test(t)
  const plain = tokens.filter((t) => !isCode(t)).flatMap((t) => t.match(/\p{L}+/gu) ?? []).map(fold)
  const english = plain.every((w) => ENGLISH_GLUE.has(w) || ENGLISH_TECHNICAL.has(w)) && plain.some((w) => ENGLISH_TECHNICAL.has(w))

  // Proper names: words with an initial capital that do not start the stretch ("the teacher Ana said"), and those in a
  // row ("Los Aromos School"). Acronyms (JSON, XML) and identifiers (FileSystemHandle) stay. In technical English
  // only the ones that appear in the text of the project are removed.
  const isName = (w: string) => PROPER_NAME.test(w) && !TECH.has(w) && (!english || !!secrets?.text.includes(` ${fold(w)} `))
  let first = true
  let out = body.replace(/[\p{L}\p{N}_$.-]+|\uE000\d+\uE001/gu, (w) => {
    const wasFirst = first
    first = false
    if (w.startsWith('\uE000')) return w
    if (wasFirst) return w
    // The period that ends the message is not part of the name.
    const end = w.match(/\.*$/)![0]
    return isName(w.slice(0, w.length - end.length)) ? MARK.name + end : w
  })
  // Names in a row become a single one; if the stretch starts with a name followed by another, it goes too.
  out = out.replace(new RegExp(`^\\p{Lu}\\p{Ll}+(?=\\s+${escapeRe(MARK.name)})`, 'u'), (w) => (TECH.has(w) ? w : MARK.name))

  // Sentences: a stretch of 4 words or more that is not technical English is considered a person's text.
  const words = wordsOf(out)
  if (words.length >= 4 && !english) return lead + MARK.text + (/\s$/.test(seg) ? ' ' : '')

  // Pieces that appear verbatim in the text of the project (3 words in a row or more).
  if (secrets && words.length >= 3) {
    for (let i = 0; i + 3 <= words.length; i++) if (secrets.text.includes(` ${words.slice(i, i + 3).join(' ')} `)) return lead + MARK.text
  }
  return lead + out
}

/** The type of error ("TypeError", "QuotaExceededError"), only if it looks like a class name. */
export function errorType(e: unknown): string {
  const name = (e as { name?: unknown } | null)?.name
  if (typeof name === 'string' && /^[A-Za-z_$][\w$]{0,40}$/.test(name)) return name
  if (e instanceof Error) return 'Error'
  return typeof e === 'string' ? tr('Message', 'Mensaje') : typeof e
}

/**
 * Reduces a call stack to the lines of our code: "function (assets/index-abc.js:1:2345)". Those from other origins
 * (browser extensions) are left out.
 */
export function scrubStack(stack: string | undefined, origin: string, max = 5): string[] {
  if (!stack) return []
  const out: string[] = []
  for (const line of stack.split('\n')) {
    // Chrome: "    at fn (https://x/assets/a.js:1:2)" or "    at https://x/assets/a.js:1:2"; Safari/Firefox: "fn@https://x/a.js:1:2"
    const m = /^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) ?? /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/.exec(line)
    if (!m) continue
    const [, fn, url, ln, col] = m
    if (!url.startsWith(origin)) continue
    const file = url.slice(origin.length).replace(/^\//, '').replace(/\?.*$/, '')
    const name = fn && /^[\w$.<>[\] ]{1,60}$/.test(fn) ? `${fn.replace(/^async /, '')} ` : ''
    out.push(`${name}(${file}:${ln}:${col})`)
    if (out.length >= max) break
  }
  return out
}
