// Text of "Report a problem": compact, plain text, to paste in a chat or an email.
// Only technical data, figures of the project and the errors already clean; the only thing written by the person is their note.

import { plainNotes } from '../store/study.ts'
import { NAME } from '../brand.ts'
import { lang, locale, tr } from '../i18n.ts'
import type { Project } from '../qdpx/model.ts'
import type { ErrorEntry, ErrorKind } from './errorLog.ts'
import { scrubMessage, type ProjectSecrets } from './scrub.ts'

export interface Environment {
  version: string
  /** ISO */
  buildDate: string
  now: Date
  timeZone?: string
  userAgent: string
  /** real version of the system (Chrome gives it separately: the Mac user agent always says 10.15.7) */
  platformVersion?: string
  /** full version of the browser, if known */
  browserVersion?: string
  screen: { width: number; height: number; dpr: number }
  viewport: { width: number; height: number }
  language: string
  /** opened as an installed app (its own window) */
  standalone: boolean
  online: boolean
  persisted?: boolean
  usage?: number
  quota?: number
  opfs?: boolean
  webgpu?: 'sí' | 'no' | 'sin adaptador'
  cores?: number
  /** approximate GB */
  memory?: number
}

export interface ReportInput {
  env: Environment
  /** current tab or screen */
  screen: string
  counts?: ProjectCounts
  /** what the person wrote (goes as is: it is theirs) */
  note: string
  /** the oldest first (as in the log) */
  entries: ErrorEntry[]
  /** id of this page load (to mark what happened before reloading) */
  load: string
  /** contents of the open project, for one last cleaning pass */
  secrets?: ProjectSecrets
  origin?: string
}

export interface ProjectCounts {
  documents: number
  /** by type: text, pdf, picture, audio, video */
  kinds: Record<string, number>
  quotes: number
  codes: number
  memos: number
  groups: number
  networks: number
  coders: number
}

const KIND_LABEL: Record<string, string> = {
  text: tr('text', 'texto'),
  pdf: 'PDF',
  picture: tr('image', 'imagen'),
  audio: 'audio',
  video: 'video',
}
const ERROR_KIND_LABEL: Record<ErrorKind, string> = {
  error: 'error',
  promesa: tr('promise', 'promesa'),
  consola: tr('console', 'consola'),
  pantalla: tr('screen', 'pantalla'),
  aviso: tr('notice', 'aviso'),
}
const WEBGPU_LABEL: Record<NonNullable<Environment['webgpu']>, string> = {
  sí: tr('yes', 'sí'),
  no: 'no',
  'sin adaptador': tr('no adapter', 'sin adaptador'),
}

/** Only figures: no names. */
export function projectCounts(p: Project): ProjectCounts {
  const kinds: Record<string, number> = {}
  for (const s of Object.values(p.sources)) kinds[s.kind] = (kinds[s.kind] ?? 0) + 1
  return {
    documents: p.sourceOrder.length,
    kinds,
    quotes: Object.keys(p.selections).length,
    codes: Object.keys(p.codes).length,
    memos: plainNotes(p).length,
    groups: Object.keys(p.sets).length,
    networks: Object.keys(p.graphs).length,
    coders: Object.keys(p.users).length,
  }
}

/** "Chrome 143.0.7499.4 · macOS 15.2" from the user agent (and the real version of the system, if available). */
export function describeBrowser(ua: string, platformVersion?: string, browserVersion?: string): string {
  const pick = (re: RegExp) => re.exec(ua)?.[1]
  let browser = tr('Unknown browser', 'Navegador desconocido')
  if (pick(/Edg\/([\d.]+)/)) browser = `Edge ${browserVersion ?? pick(/Edg\/([\d.]+)/)}`
  else if (pick(/OPR\/([\d.]+)/)) browser = `Opera ${pick(/OPR\/([\d.]+)/)}`
  else if (pick(/Firefox\/([\d.]+)/)) browser = `Firefox ${pick(/Firefox\/([\d.]+)/)}`
  else if (pick(/(?:Chrome|CriOS)\/([\d.]+)/)) browser = `Chrome ${browserVersion ?? pick(/(?:Chrome|CriOS)\/([\d.]+)/)}`
  else if (pick(/Version\/([\d.]+).*Safari/)) browser = `Safari ${pick(/Version\/([\d.]+).*Safari/)}`

  const short = (v?: string) => v?.split('.').slice(0, 2).join('.').replace(/\.0$/, '')
  let os = tr('unknown system', 'sistema desconocido')
  if (/iPhone|iPad/.test(ua)) os = `iOS ${pick(/OS (\d+[_\d]*)/)?.replace(/_/g, '.') ?? ''}`.trim()
  else if (/Mac OS X/.test(ua)) os = `macOS ${short(platformVersion) ?? pick(/Mac OS X (\d+[_\d]*)/)?.replace(/_/g, '.') ?? ''}`.trim()
  else if (/Windows NT/.test(ua)) {
    // Windows 11 also says "NT 10.0"; the real version (13 or higher) only comes separately.
    const major = Number(platformVersion?.split('.')[0])
    os = platformVersion ? (major >= 13 ? 'Windows 11' : 'Windows 10') : `Windows (NT ${pick(/Windows NT ([\d.]+)/)})`
  } else if (/Android/.test(ua)) os = `Android ${pick(/Android ([\d.]+)/) ?? ''}`.trim()
  else if (/CrOS/.test(ua)) os = 'ChromeOS'
  else if (/Linux/.test(ua)) os = 'Linux'
  return `${browser} · ${os}`
}

/** 12.3 MB */
export function fmtBytes(n?: number): string {
  if (n === undefined || !Number.isFinite(n)) return '?'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (n >= 1000 && i < units.length - 1) {
    n /= 1000
    i++
  }
  return `${n.toLocaleString(locale, { maximumFractionDigits: n < 100 && i > 0 ? 1 : 0 })} ${units[i]}`
}

const two = (n: number) => String(n).padStart(2, '0')
/** 2026-12-20 15:42:10 in English, 20-12-2026 15:42:10 in Spanish (local time) */
function fmtDateTime(d: Date, seconds = true): string {
  const [y, m, day] = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())]
  return `${lang === 'es' ? `${day}-${m}-${y}` : `${y}-${m}-${day}`} ${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`
}

const yesNo = (b?: boolean) => (b === undefined ? '?' : b ? tr('yes', 'sí') : 'no')
const n = (x: number, one: string, many: string) => `${x.toLocaleString(locale)} ${x === 1 ? one : many}`

/** Builds the text of the report. */
export function formatReport(r: ReportInput): string {
  const e = r.env
  const lines: string[] = []
  lines.push(`${tr('PROBLEM REPORT', 'REPORTE DE PROBLEMA')} · ${NAME}`)
  const build = Date.parse(e.buildDate)
  lines.push(`${tr('Version', 'Versión')}: ${e.version}${Number.isFinite(build) ? ` (build ${fmtDateTime(new Date(build), false)})` : ''}`)
  lines.push(`${tr('Date', 'Fecha')}: ${fmtDateTime(e.now)}${e.timeZone ? ` (${e.timeZone})` : ''}`)
  lines.push(`${tr('Browser', 'Navegador')}: ${describeBrowser(e.userAgent, e.platformVersion, e.browserVersion)}`)
  lines.push(
    `${tr('Screen', 'Pantalla')}: ${e.screen.width}×${e.screen.height} ×${e.screen.dpr} · ${tr('window', 'ventana')} ${e.viewport.width}×${e.viewport.height}` +
      `${e.cores ? ` · ${e.cores} ${tr('cores', 'núcleos')}` : ''}${e.memory ? ` · ${e.memory} GB` : ''}`,
  )
  lines.push(
    `${tr('Language', 'Idioma')}: ${e.language} · ${tr('installed as an app', 'instalada como app')}: ${yesNo(e.standalone)} · ${tr('online', 'en línea')}: ${yesNo(e.online)}`,
  )
  lines.push(
    `${tr('Storage', 'Almacenamiento')}: ${tr('persistent', 'persistente')} ${yesNo(e.persisted)} · ` +
      `${tr(`uses ${fmtBytes(e.usage)} of ${fmtBytes(e.quota)}`, `usa ${fmtBytes(e.usage)} de ${fmtBytes(e.quota)}`)} · OPFS ${yesNo(e.opfs)} · WebGPU ${e.webgpu ? WEBGPU_LABEL[e.webgpu] : '?'}`,
  )
  lines.push(`${tr('Where', 'Dónde')}: ${r.screen}`)
  if (r.counts) {
    const c = r.counts
    const kinds = Object.entries(c.kinds)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${v} ${KIND_LABEL[k] ?? k}`)
      .join(', ')
    lines.push(
      `${tr('Open project', 'Proyecto abierto')}: ${n(c.documents, tr('document', 'documento'), tr('documents', 'documentos'))}${kinds ? ` (${kinds})` : ''} · ` +
        `${n(c.quotes, tr('quote', 'cita'), tr('quotes', 'citas'))} · ${n(c.codes, tr('code', 'código'), tr('codes', 'códigos'))} · ` +
        `${n(c.memos, 'memo', 'memos')} · ${n(c.groups, tr('group', 'grupo'), tr('groups', 'grupos'))} · ${n(c.networks, tr('network', 'red'), tr('networks', 'redes'))} · ` +
        `${n(c.coders, tr('coder', 'codificador'), tr('coders', 'codificadores'))}`,
    )
  } else lines.push(tr('Open project: none', 'Proyecto abierto: ninguno'))

  lines.push('')
  lines.push(tr('What I was doing:', 'Qué estaba haciendo:'))
  lines.push(r.note.trim() || tr('(no comment)', '(sin comentario)'))

  lines.push('')
  if (!r.entries.length) lines.push(tr('Errors recorded: none', 'Errores registrados: ninguno'))
  else {
    lines.push(tr(`Errors recorded (${r.entries.length}, the most recent first):`, `Errores registrados (${r.entries.length}, el más reciente primero):`))
    const list = [...r.entries].reverse()
    list.forEach((x, i) => {
      const at = new Date(x.at)
      const head = [
        `${i + 1}) ${fmtDateTime(at)}`,
        x.where,
        (ERROR_KIND_LABEL[x.kind] ?? x.kind) + (x.count > 1 ? ` ×${x.count}` : ''),
        x.load !== r.load ? tr('before reloading', 'antes de recargar') : undefined,
      ]
        .filter(Boolean)
        .join(' · ')
      lines.push(head)
      // One last pass with the contents of the open project (the log is already clean, but the project may have changed).
      const msg = r.secrets ? scrubMessage(x.message, { origin: r.origin, secrets: r.secrets }) : x.message
      lines.push(`${x.type}${msg ? `: ${msg}` : ''}`)
      for (const f of x.frames) lines.push(`  ${tr('at', 'en')} ${f}`)
    })
  }
  return lines.join('\n')
}
