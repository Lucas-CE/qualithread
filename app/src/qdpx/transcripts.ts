// Audio and video transcripts: read them from subtitles (.srt, .vtt) or text with timestamps, build the text with
// its sync points (REFI-QDA: SyncPoint = position in the text + millisecond) and convert between position and
// time.

import type { Transcript } from './model.ts'

export interface Segment {
  startMs: number
  endMs?: number
  text: string
}

/** "01:02:03,450", "1:02:03.4", "02:03" or "[00:12]" → milliseconds. */
export function parseTime(s: string): number | undefined {
  const m = /^\[?\(?\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?\s*\)?\]?$/.exec(s.trim())
  if (!m) return undefined
  const [, h, min, sec, frac] = m
  if (Number(min) > 59 && h !== undefined) return undefined
  if (Number(sec) > 59) return undefined
  const ms = frac ? Number(frac.padEnd(3, '0')) : 0
  return ((Number(h ?? 0) * 60 + Number(min)) * 60 + Number(sec)) * 1000 + ms
}

/** 83 450 → "1:23" (or "1:02:03" past the hour). */
export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
}

const CUE = /^\s*(\S+)\s*-->\s*(\S+)/
/** Timestamp at the start of a line: "[00:01:23] text", "(1:23) text", "00:01:23 Ana: text". */
const LEADING = /^\s*(\[\s*[\d:.,]+\s*\]|\(\s*[\d:.,]+\s*\)|\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*[-–—:]?\s*/

/**
 * Reads SRT or WebVTT subtitles (also Teams or Zoom transcripts, which use the same format) or a text where each
 * turn starts with its timestamp. Returns the segments in order; if the text has no timestamps it returns [] (it is
 * used as a transcript without sync).
 */
export function parseTimedText(src: string): Segment[] {
  const lines = src.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n')
  if (lines.some((l) => CUE.test(l))) return parseCues(lines)
  const out: Segment[] = []
  for (const line of lines) {
    const m = LEADING.exec(line)
    const at = m ? parseTime(m[1].replace(/[[\]()]/g, '')) : undefined
    if (m && at !== undefined) {
      out.push({ startMs: at, text: line.slice(m[0].length).trim() })
    } else if (out.length && line.trim()) {
      // Line that continues the previous one (paragraph of several lines).
      const last = out[out.length - 1]
      last.text = last.text ? `${last.text}\n${line.trim()}` : line.trim()
    }
  }
  // One or two loose times in the text ("at 10:30") do not make it a transcript with times.
  return out.length >= 3 ? closeSegments(out.filter((s) => s.text)) : []
}

function parseCues(lines: string[]): Segment[] {
  const out: Segment[] = []
  let cur: Segment | null = null
  for (const raw of lines) {
    const line = raw.trim()
    const m = CUE.exec(line)
    if (m) {
      const startMs = parseTime(m[1])
      const endMs = parseTime(m[2])
      if (startMs === undefined) continue
      cur = { startMs, endMs, text: '' }
      out.push(cur)
      continue
    }
    if (!line) {
      cur = null
      continue
    }
    if (!cur) continue // SRT cue number, WEBVTT header, NOTE, etc.
    // Remove WebVTT tags (<v Ana>, <i>, <00:01.000>) but keep the name of who is speaking.
    const voice = /^<v(?:\.[^ >]*)?\s+([^>]+)>/.exec(line)
    const text = line.replace(/<[^>]+>/g, '').trim()
    const piece = voice && !cur.text ? `${voice[1].trim()}: ${text}` : text
    cur.text = cur.text ? `${cur.text} ${piece}` : piece
  }
  return closeSegments(mergeSpeakerless(out.filter((s) => s.text)))
}

/**
 * Teams and Zoom split a single turn into many short subtitles: consecutive segments by the same person
 * ("Name: …") are joined into a single turn.
 */
function mergeSpeakerless(segs: Segment[]): Segment[] {
  const speaker = (t: string) => /^([^:\n]{1,40}):\s/.exec(t)?.[1]
  const out: Segment[] = []
  for (const s of segs) {
    const prev = out[out.length - 1]
    const who = speaker(s.text)
    if (prev && who && speaker(prev.text) === who) {
      prev.text = `${prev.text} ${s.text.slice(who.length + 1).trim()}`
      prev.endMs = s.endMs ?? prev.endMs
      continue
    }
    out.push({ ...s })
  }
  return out
}

/** Each segment ends where the next one starts if it had no end. */
function closeSegments(segs: Segment[]): Segment[] {
  const sorted = [...segs].sort((a, b) => a.startMs - b.startMs)
  return sorted.map((s, i) => ({ ...s, endMs: s.endMs ?? sorted[i + 1]?.startMs }))
}

/**
 * Text of the transcript (one segment per paragraph) with a sync point at the start of each segment and another
 * at the end of the last one.
 */
export function transcriptFromSegments(id: string, name: string, segs: Segment[]): Transcript {
  let text = ''
  const syncPoints: Transcript['syncPoints'] = []
  segs.forEach((s, i) => {
    if (i) text += '\n\n'
    syncPoints.push({ id: `${id}-sp${i}`, timeMs: s.startMs, position: text.length })
    text += s.text
  })
  const last = segs[segs.length - 1]
  if (last?.endMs !== undefined) syncPoints.push({ id: `${id}-sp${segs.length}`, timeMs: last.endMs, position: text.length })
  return { id, name, text, syncPoints }
}

/** Sync points sorted by position, without repeating a position. */
function points(t: Transcript) {
  const seen = new Set<number>()
  return [...t.syncPoints].sort((a, b) => a.position - b.position || a.timeMs - b.timeMs).filter((p) => !seen.has(p.position) && seen.add(p.position))
}

/** Time (ms) of a position in the text, interpolating between the neighboring sync points. */
export function timeAt(t: Transcript, position: number): number | undefined {
  const pts = points(t)
  if (!pts.length) return undefined
  if (position <= pts[0].position) return pts[0].timeMs
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    if (position <= b.position) {
      if (b.position === a.position) return a.timeMs
      return Math.round(a.timeMs + ((position - a.position) / (b.position - a.position)) * (b.timeMs - a.timeMs))
    }
  }
  return pts[pts.length - 1].timeMs
}

/** Position in the text heard at millisecond `ms` (the inverse of `timeAt`), interpolating between points. */
export function positionAt(t: Transcript, ms: number): number | undefined {
  const pts = points(t)
  if (!pts.length) return undefined
  if (ms <= pts[0].timeMs) return pts[0].position
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i]
    const b = pts[i + 1]
    if (ms <= b.timeMs) {
      if (b.timeMs <= a.timeMs) return b.position
      return Math.round(a.position + ((ms - a.timeMs) / (b.timeMs - a.timeMs)) * (b.position - a.position))
    }
  }
  return t.text?.length ?? pts[pts.length - 1].position
}

/**
 * Text of the transcript heard between `beginMs` and `endMs`, in whole words (the exact position inside a segment is
 * an estimate). Empty if the transcript has no timestamps or does not cover that time.
 */
export function textBetween(t: Transcript, beginMs: number, endMs: number): string {
  const text = t.text ?? ''
  const a = positionAt(t, beginMs)
  const b = positionAt(t, endMs)
  if (a === undefined || b === undefined || b <= a) return ''
  let start = a
  let end = b
  while (start > 0 && !/\s/.test(text[start - 1])) start--
  while (end < text.length && !/\s/.test(text[end])) end++
  return text.slice(start, end).replace(/\s+/g, ' ').trim()
}

/** Segment of the text being heard at millisecond `ms`: between the last point ≤ ms and the next one. */
export function spanAt(t: Transcript, ms: number): { start: number; end: number } | undefined {
  const pts = points(t)
  if (!pts.length || t.text === undefined) return undefined
  let i = -1
  for (let k = 0; k < pts.length; k++) if (pts[k].timeMs <= ms) i = k
  if (i < 0) return undefined
  const start = pts[i].position
  const end = pts[i + 1]?.position ?? t.text.length
  // Past the last point (end of the last segment) nothing is being heard anymore.
  if (i === pts.length - 1 && start >= t.text.length) return undefined
  return end > start ? { start, end } : undefined
}

export const TIMED_TEXT_ACCEPT = '.srt,.vtt,.txt,.md,.docx,.odt'

/** Segment of a transcript to correct: its text (without the trailing space) and from which millisecond it is heard. */
export interface EditableSegment {
  start: number
  /** end of the segment's text, without the line breaks that separate it from the next one */
  end: number
  /** end of the segment with its separator */
  next: number
  timeMs?: number
  text: string
}

/** Splits the transcript into its segments (between sync points), to correct each one. */
export function editableSegments(t: Transcript): EditableSegment[] {
  const text = t.text ?? ''
  const cuts = [...new Set([0, ...t.syncPoints.map((p) => p.position).filter((p) => p > 0 && p < text.length)])].sort((a, b) => a - b)
  return cuts.map((start, i) => {
    const next = cuts[i + 1] ?? text.length
    const body = text.slice(start, next).replace(/\s+$/, '')
    const sp = t.syncPoints.find((p) => p.position === start)
    return { start, end: start + body.length, next, timeMs: sp?.timeMs, text: body }
  })
}
