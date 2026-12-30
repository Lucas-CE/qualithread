// Load the transcript of an audio or video: subtitles (.srt, .vtt from Zoom/Teams), text with timestamps or a Word
// file without times (it is not synced, but it can be coded all the same).

import { AudioLines, FileText } from 'lucide-react'
import { useState } from 'react'
import { tr } from '../../i18n.ts'
import { DocumentError } from '../../qdpx/documents.ts'
import type { Archive, Project, Source } from '../../qdpx/model.ts'
import { TIMED_TEXT_ACCEPT } from '../../qdpx/transcripts.ts'
import { cmdAddTranscript } from '../../store/media.ts'
import type { Edit } from '../edit.tsx'
import { readTranscriptFile } from './transcriptFile.ts'
import { Transcriber } from './Transcriber.tsx'

export function TranscriptLoader({ p, archive, source, edit, compact }: { p: Project; archive: Archive; source: Source; edit: Edit; compact?: boolean }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [transcribing, setTranscribing] = useState(false)

  const load = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setMsg(null)
    try {
      const { transcript, synced } = await readTranscriptFile(file)
      edit.run(cmdAddTranscript(p, source.id, transcript))
      setMsg(
        synced
          ? { ok: true, text: tr(
              `Loaded with ${transcript.syncPoints.length > 2 ? `${transcript.syncPoints.length - 1} segments` : '1 segment'} synced to the ${source.kind === 'video' ? 'video' : 'audio'}.`,
              `Se cargó con ${transcript.syncPoints.length - 1 || 1} tramos sincronizados con el ${source.kind === 'video' ? 'video' : 'audio'}.`,
            ) }
          : { ok: false, text: tr('The file has no timestamps: the transcript can be read and coded, but it does not follow the playback.', 'El archivo no trae marcas de tiempo: la transcripción se puede leer y codificar, pero no sigue la reproducción.') },
      )
    } catch (e) {
      setMsg({ ok: false, text: e instanceof DocumentError ? e.message : tr(`Could not be read: ${(e as Error).message}`, `No se pudo leer: ${(e as Error).message}`) })
    }
    setBusy(false)
  }

  return (
    <div className={`transcript-loader${compact ? ' compact' : ''}`}>
      {!compact && (
        <div>
          <strong>{tr(`This ${source.kind === 'video' ? 'video' : 'audio'} has no transcript yet.`, `Este ${source.kind === 'video' ? 'video' : 'audio'} todavía no tiene transcripción.`)}</strong>
          <p className="muted small">
            {tr('Transcribe it right here, without uploading the audio to any service, or load one you already have: subtitles (.srt or .vtt, like those from Zoom and Teams), a text with the time at the start of each turn (“[00:01:23] A: …”) or a Word file. With timestamps, the text follows the playback and each quote keeps its minute.', 'Transcríbelo aquí mismo, sin subir el audio a ningún servicio, o carga una que ya tengas: subtítulos (.srt o .vtt, como los de Zoom y Teams), un texto con la hora al inicio de cada intervención («[00:01:23] R: …») o un Word. Con marcas de tiempo, el texto sigue la reproducción y cada cita queda con su minuto.')}
          </p>
        </div>
      )}
      <div className="transcript-actions">
      {source.mediaFile?.status === 'ok' && !transcribing && (
        <button className={compact ? 'ghost small' : 'primary small'} onClick={() => setTranscribing(true)}>
          <AudioLines size={14} /> {compact ? tr('Transcribe again', 'Transcribir de nuevo') : tr('Transcribe on this computer', 'Transcribir en este computador')}
        </button>
      )}
      <label className={`ghost small file${busy ? ' busy' : ''}`}>
        <FileText size={14} /> {busy ? tr('Reading…', 'Leyendo…') : compact ? tr('Load another transcript', 'Cargar otra transcripción') : tr('Load transcript', 'Cargar transcripción')}
        <input
          type="file"
          accept={TIMED_TEXT_ACCEPT}
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            void load(f)
          }}
        />
      </label>
      </div>
      {transcribing && <Transcriber p={p} archive={archive} source={source} edit={edit} onClose={() => setTranscribing(false)} />}
      {msg && <p className={`small ${msg.ok ? 'muted' : 'warn-text'}`}>{msg.text}</p>}
    </div>
  )
}
