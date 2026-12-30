import type { Code, Project, Selection } from '../qdpx/model.ts'
import { locale } from '../i18n.ts'

const PALETTE = ['#4c6ef5', '#e8590c', '#2b8a3e', '#c2255c', '#7048e8', '#0c8599', '#e67700', '#5c940d', '#a61e4d', '#1971c2']

function hash(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function codeColor(code: Code | undefined): string {
  if (!code) return '#868e96'
  return code.color ?? PALETTE[hash(code.id) % PALETTE.length]
}

/** Color of the quote: that of the first code applied. */
export function selectionColor(p: Project, sel: Selection): string {
  const first = sel.codingIds[0]
  return first ? codeColor(p.codes[p.codings[first]?.codeId]) : '#adb5bd'
}

export function codesOf(p: Project, sel: Selection): Code[] {
  const seen = new Set<string>()
  const out: Code[] = []
  for (const cid of sel.codingIds) {
    const code = p.codes[p.codings[cid]?.codeId]
    if (code && !seen.has(code.id)) {
      seen.add(code.id)
      out.push(code)
    }
  }
  return out
}

/** Quotes by code (what ATLAS.ti calls "groundedness" = number of distinct quotes). */
export function selectionsByCode(p: Project): Map<string, Selection[]> {
  const map = new Map<string, Selection[]>()
  for (const coding of Object.values(p.codings)) {
    const sel = p.selections[coding.selectionId]
    if (!sel) continue
    const list = map.get(coding.codeId) ?? []
    if (!list.includes(sel)) list.push(sel)
    map.set(coding.codeId, list)
  }
  return map
}

/** Quotes of a code and of all its subcodes. */
export function selectionsUnder(p: Project, byCode: Map<string, Selection[]>, codeId: string): Selection[] {
  const out = new Set<Selection>()
  const walk = (id: string) => {
    for (const s of byCode.get(id) ?? []) out.add(s)
    for (const c of p.codes[id]?.childIds ?? []) walk(c)
  }
  walk(codeId)
  return [...out]
}

export interface Segment {
  start: number
  end: number
  ids: string[]
}

/** Splits the text into segments by where the quotes start and end (supports overlaps). */
export function segments(length: number, ranges: { id: string; start: number; end: number }[]): Segment[] {
  const cuts = new Set<number>([0, length])
  for (const r of ranges) {
    cuts.add(Math.max(0, Math.min(r.start, length)))
    cuts.add(Math.max(0, Math.min(r.end, length)))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const out: Segment[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const start = points[i]
    const end = points[i + 1]
    if (end <= start) continue
    const ids = ranges.filter((r) => r.start <= start && r.end >= end && r.end > r.start).map((r) => r.id)
    out.push({ start, end, ids })
  }
  return out
}

/** Passage with context before and after, cut at word boundaries. */
export function withContext(text: string, start: number, end: number, size = 140) {
  let a = Math.max(0, start - size)
  let b = Math.min(text.length, end + size)
  if (a > 0) {
    const sp = text.indexOf(' ', a)
    if (sp !== -1 && sp < start) a = sp + 1
  }
  if (b < text.length) {
    const sp = text.lastIndexOf(' ', b)
    if (sp > end) b = sp
  }
  return {
    before: (a > 0 ? '…' : '') + text.slice(a, start),
    quote: text.slice(start, end),
    after: text.slice(end, b) + (b < text.length ? '…' : ''),
  }
}

export function formatMs(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}

export function mimeFor(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    wav: 'audio/wav',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  }
  return map[ext] ?? 'application/octet-stream'
}

/** Category path of a code (without the code itself): "Emotions › Negative". */
export function codePath(p: Project, code: Code): string {
  const parts: string[] = []
  let c: Code | undefined = p.codes[code.parentId ?? '']
  while (c && parts.length < 5) {
    parts.unshift(c.name)
    c = c.parentId ? p.codes[c.parentId] : undefined
  }
  return parts.join(' › ')
}

/** Default color of a new code: the next one in the palette that is used least. */
export const NEW_CODE_COLORS = PALETTE
export function nextColor(p: Project): string {
  const used = new Map<string, number>()
  for (const c of Object.values(p.codes)) if (c.color) used.set(c.color.toLowerCase(), (used.get(c.color.toLowerCase()) ?? 0) + 1)
  return [...NEW_CODE_COLORS].sort((a, b) => (used.get(a) ?? 0) - (used.get(b) ?? 0))[0]
}

/** "1 quote", "3 quotes". */
export function plural(n: number, word: string): string {
  return `${n.toLocaleString(locale)} ${word}${n === 1 ? '' : 's'}`
}

/** Groups quotes with exactly the same anchor (NVivo exports one per code). */
export function groupSelections(sels: Selection[]): Selection[][] {
  const groups = new Map<string, Selection[]>()
  for (const s of sels) {
    const k = JSON.stringify(s.anchor)
    groups.set(k, [...(groups.get(k) ?? []), s])
  }
  const order = (s: Selection) => {
    const a = s.anchor
    if (a.kind === 'whole') return -1
    if (a.kind === 'text') return a.start
    // In audio and video, segment quotes and transcript quotes are sorted together by time.
    if (a.kind === 'transcript') return a.beginMs ?? a.start
    if (a.kind === 'av') return a.beginMs
    if (a.kind === 'pdf') return a.page * 1e6 - a.y1
    if (a.kind === 'picture') return a.y1 * 1e4 + a.x1
    return 0
  }
  return [...groups.values()].sort((a, b) => order(a[0]) - order(b[0]))
}

/** Initials of a name ("Ana Pérez" → "AP"), for avatars. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w[0] ?? ''))
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase()
}
