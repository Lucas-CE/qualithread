// PDF, image, audio and video documents added from the app, and their transcripts.

import type { FileRef, Project, Source, SourceKind, Transcript } from '../qdpx/model.ts'
import { tr } from '../i18n.ts'
import { applyChanges, mapThrough, segmentChanges } from '../qdpx/textEdit.ts'
import { editableSegments, formatTime, textBetween } from '../qdpx/transcripts.ts'
import { cmdDeleteQuotation, combine, newId, quotationName, type Ctx } from './commands.ts'
import { correction, remapQuotes, type Correction } from './correct.ts'
import type { Command, Op } from './ops.ts'

export function makeMediaSource(ctx: Ctx, kind: Exclude<SourceKind, 'text'>, name: string, file: FileRef, text?: string): Source {
  return {
    id: newId(),
    kind,
    name: name.trim() || tr('Document', 'Documento'),
    text,
    mediaFile: file,
    transcripts: [],
    selectionIds: [],
    noteIds: [],
    variableValues: [],
    createdBy: ctx.userId,
    created: new Date().toISOString(),
  }
}

/** Adds a transcript to the audio or video document (or replaces it if it has the same id). */
export function cmdAddTranscript(p: Project, sourceId: string, t: Transcript, label?: string): Command | null {
  const s = p.sources[sourceId]
  if (!s || (s.kind !== 'audio' && s.kind !== 'video')) return null
  const transcripts = [...s.transcripts.filter((x) => x.id !== t.id), t]
  return { label: label ?? tr(`Load the transcript of ${s.name}`, `Cargar la transcripción de ${s.name}`), do: [{ op: 'putSource', s: { ...s, transcripts } }], undo: [{ op: 'putSource', s }] }
}

export function cmdRenameTranscript(p: Project, sourceId: string, transcriptId: string, name: string): Command | null {
  const s = p.sources[sourceId]
  const t = s?.transcripts.find((x) => x.id === transcriptId)
  if (!s || !t || !name.trim() || name.trim() === t.name) return null
  const transcripts = s.transcripts.map((x) => (x.id === transcriptId ? { ...x, name: name.trim() } : x))
  return { label: tr(`Rename the transcript ${t.name}`, `Renombrar la transcripción ${t.name}`), do: [{ op: 'putSource', s: { ...s, transcripts } }], undo: [{ op: 'putSource', s }] }
}

/** Removes the transcript with the quotes marked in it (undoing brings everything back). */
export function cmdDeleteTranscript(p: Project, sourceId: string, transcriptId: string): Command | null {
  const s = p.sources[sourceId]
  const t = s?.transcripts.find((x) => x.id === transcriptId)
  if (!s || !t) return null
  const quotes = s.selectionIds.filter((id) => {
    const a = p.selections[id]?.anchor
    return a?.kind === 'transcript' && a.transcriptId === transcriptId
  })
  const dropQuotes = quotes.map((id) => cmdDeleteQuotation(p, id))
  const after = { ...s, transcripts: s.transcripts.filter((x) => x.id !== transcriptId), selectionIds: s.selectionIds.filter((id) => !quotes.includes(id)) }
  return combine(tr(`Remove the transcript ${t.name}`, `Quitar la transcripción ${t.name}`), [...dropQuotes, { label: '', do: [{ op: 'putSource', s: after }], undo: [{ op: 'putSource', s }] }])
}

/**
 * Corrects the text of a transcript segment by segment (`bodies[i]` replaces segment i of `editableSegments`).
 * The sync points and the quotes are placed again according to what changed; a quote whose whole text was
 * deleted is removed. Undoing brings back the text and the quotes as they were.
 */
export function cmdEditTranscript(p: Project, sourceId: string, transcriptId: string, bodies: string[]): Correction | null {
  const s = p.sources[sourceId]
  const t = s?.transcripts.find((x) => x.id === transcriptId)
  if (!s || !t || t.text === undefined) return null
  const segs = editableSegments(t)
  if (bodies.length !== segs.length) return null
  const changes = segmentChanges(segs, bodies)
  if (!changes.length) return null
  const text = applyChanges(t.text, changes)
  const nt: Transcript = { ...t, text, syncPoints: t.syncPoints.map((sp) => ({ ...sp, position: mapThrough(changes, sp.position, 'start') })) }
  const ids = s.selectionIds.filter((id) => {
    const a = p.selections[id]?.anchor
    return a?.kind === 'transcript' && a.transcriptId === transcriptId
  })
  const after = { ...s, transcripts: s.transcripts.map((x) => (x.id === transcriptId ? nt : x)) }
  return correction(tr(`Correct the transcript ${t.name}`, `Corregir la transcripción ${t.name}`), s, after, remapQuotes(p, ids, t.text, text, changes))
}

// ── Audio and video segments (quotes without a transcript) ──

/** "1:05 – 1:12": the readable time of the start and the end. */
export function avSpanLabel(beginMs: number, endMs: number): string {
  return `${formatTime(beginMs)} – ${formatTime(endMs)}`
}

/**
 * Name of a segment quote: what is said during that time according to the first transcript that covers it or,
 * if there is none, "Segment 1:05 – 1:12".
 */
export function avQuoteName(src: Source | undefined, beginMs: number, endMs: number): string {
  for (const t of src?.transcripts ?? []) {
    const said = textBetween(t, beginMs, endMs)
    if (said) return quotationName(said)
  }
  const [en, es] = segmentNames(beginMs, endMs)
  return tr(en, es)
}

/** The automatic name in both languages: a project may have been coded with the interface in the other one. */
function segmentNames(beginMs: number, endMs: number): [en: string, es: string] {
  const span = avSpanLabel(beginMs, endMs)
  return [`Segment ${span}`, `Tramo ${span}`]
}

/**
 * Changes the start and end of segment quotes (those on the same segment move together). If the quote had its
 * automatic name (in either language), it is renamed after the new segment; a name given by hand is respected.
 */
export function cmdUpdateAvSpan(p: Project, quotationIds: string[], beginMs: number, endMs: number): Command | null {
  const begin = Math.max(0, Math.round(Math.min(beginMs, endMs)))
  const end = Math.round(Math.max(beginMs, endMs))
  if (end <= begin) return null
  const doOps: Op[] = []
  const undo: Op[] = []
  let label = ''
  for (const id of quotationIds) {
    const q = p.selections[id]
    if (!q || q.anchor.kind !== 'av') continue
    const a = q.anchor
    if (a.beginMs === begin && a.endMs === end) continue
    const src = p.sources[q.sourceId]
    const automatic = q.name === avQuoteName(src, a.beginMs, a.endMs) || segmentNames(a.beginMs, a.endMs).includes(q.name)
    const name = automatic ? avQuoteName(src, begin, end) : q.name
    doOps.push({ op: 'putQuotation', q: { ...q, name, anchor: { kind: 'av', beginMs: begin, endMs: end } } })
    undo.push({ op: 'putQuotation', q })
    if (!label) {
      const moved = a.endMs - a.beginMs === end - begin
      const shown = q.name || tr('unnamed', 'sin nombre')
      const span = avSpanLabel(begin, end)
      label = moved
        ? tr(`Move segment “${shown}” to ${span}`, `Mover tramo «${shown}» a ${span}`)
        : tr(`Adjust segment “${shown}” to ${span}`, `Ajustar tramo «${shown}» a ${span}`)
    }
  }
  return doOps.length ? { label, do: doOps, undo } : null
}
