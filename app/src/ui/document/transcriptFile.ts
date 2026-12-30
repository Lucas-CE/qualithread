// Read the file of a transcript (subtitles, text with timestamps or Word).
import { tr } from '../../i18n.ts'
import { DocumentError, readDocumentFile } from '../../qdpx/documents.ts'
import type { Transcript } from '../../qdpx/model.ts'
import { parseTimedText, transcriptFromSegments } from '../../qdpx/transcripts.ts'
import { newId } from '../../store/commands.ts'

/** Reads a transcript file. Throws DocumentError with a message for the user. */
export async function readTranscriptFile(file: File): Promise<{ transcript: Transcript; synced: boolean }> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const ext = (/\.([^.]+)$/.exec(file.name)?.[1] ?? '').toLowerCase()
  const raw = ext === 'srt' || ext === 'vtt' ? new TextDecoder().decode(bytes) : (await readDocumentFile(file.name, bytes)).text
  const id = newId()
  const name = tr(`Transcript (${file.name})`, `Transcripción (${file.name})`)
  const segs = parseTimedText(raw)
  if (segs.length) return { transcript: transcriptFromSegments(id, name, segs), synced: true }
  const text = raw.replace(/\r\n?/g, '\n').trim()
  if (!text) throw new DocumentError(tr('The file is empty.', 'El archivo está vacío.'))
  return { transcript: { id, name, text, syncPoints: [] }, synced: false }
}
