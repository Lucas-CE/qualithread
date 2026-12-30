// Prepare the audio to transcribe it in parts, and join what the model returns into turns with their time.
// Pure functions: the model runs in src/ai/whisper.worker.ts.

import type { Segment } from '../qdpx/transcripts.ts'

export interface AudioPart {
  /** samples [start, end) */
  start: number
  end: number
}

/**
 * Cuts the audio into parts of `minSec` to `maxSec` seconds, each one ending at the quietest moment of that
 * margin (0.25 s windows), so as not to split words. Whisper processes 30 s at a time.
 */
export function splitAtSilence(samples: Float32Array, rate: number, maxSec = 28, minSec = 18): AudioPart[] {
  const total = samples.length
  const max = Math.floor(maxSec * rate)
  const min = Math.floor(minSec * rate)
  const win = Math.max(1, Math.floor(0.25 * rate))
  const parts: AudioPart[] = []
  let start = 0
  while (total - start > max) {
    let best = start + max
    let bestEnergy = Infinity
    for (let w = start + min; w + win <= start + max; w += Math.floor(win / 2)) {
      let e = 0
      for (let i = w; i < w + win; i++) e += samples[i] * samples[i]
      if (e < bestEnergy) {
        bestEnergy = e
        best = w + Math.floor(win / 2)
      }
    }
    parts.push({ start, end: best })
    start = best
  }
  if (total > start) parts.push({ start, end: total })
  return parts
}

/** What the model returns for one part: phrases with their time (seconds from the start of the part). */
export interface PartResult {
  offsetSec: number
  chunks: { timestamp: [number, number | null]; text: string }[]
}

/** Phrases Whisper makes up in silences or at the end (subtitle credits, thanks), in Spanish and in English. */
const HALLUCINATION =
  /^(subtítulos (realizados )?por|gracias por ver|suscríbete|¡?gracias\.?!?$|\[música\]|\(música\)|\.\.\.|(subtitles|captions|transcribed|transcription) by|(thanks|thank you)( so much| very much)? for watching|(please )?subscribe|thank you\.?!?$|\[music\]|\(music\))/i

/** An English question has no "¿" to announce it: a whole phrase from its capital letter to the "?". */
const ENGLISH_QUESTION = /^\p{Lu}[^¿]*\?$/u

/**
 * Joins the phrases into turns (paragraphs). Whisper does not tell who is speaking, so we split where a change of
 * speaker is most likely: a pause of `pauseSec` or more, after a question or before one (it starts with "¿" or is
 * an English question); also if the paragraph is already long. Drops phrases that are empty, repeated in a row or
 * typical hallucinations of the model.
 */
export function segmentsFromParts(parts: PartResult[], pauseSec = 1, maxChars = 600): Segment[] {
  const phrases: { start: number; end: number; text: string }[] = []
  for (const part of parts) {
    for (const c of part.chunks) {
      const text = c.text.replace(/\s+/g, ' ').trim()
      if (!text || HALLUCINATION.test(text)) continue
      const start = part.offsetSec + c.timestamp[0]
      const end = part.offsetSec + (c.timestamp[1] ?? c.timestamp[0])
      const prev = phrases[phrases.length - 1]
      if (prev && prev.text === text && start - prev.end < 2) continue
      phrases.push({ start, end: Math.max(end, start), text })
    }
  }
  const out: Segment[] = []
  let cur: { start: number; end: number; text: string } | null = null
  for (const ph of phrases) {
    const turn = !cur || ph.start - cur.end >= pauseSec || /\?$/.test(cur.text) || ph.text.startsWith('¿') || ENGLISH_QUESTION.test(ph.text) || cur.text.length + ph.text.length >= maxChars
    if (cur && !turn) {
      cur.text = `${cur.text} ${ph.text}`
      cur.end = ph.end
      continue
    }
    if (cur) out.push(toSegment(cur))
    cur = { ...ph }
  }
  if (cur) out.push(toSegment(cur))
  return out
}

function toSegment(c: { start: number; end: number; text: string }): Segment {
  return { startMs: Math.round(c.start * 1000), endMs: Math.round(c.end * 1000), text: c.text }
}

/** Mixes the channels down to mono. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]
  const out = new Float32Array(channels[0].length)
  for (const ch of channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / channels.length
  return out
}
