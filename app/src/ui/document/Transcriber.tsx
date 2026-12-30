// Transcribe an audio or video on this computer with Whisper: the quality is chosen automatically (it can be changed),
// see the model download (only the first time) and the progress, and when it finishes it becomes a synced transcript.

import { AudioLines, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { tr } from '../../i18n.ts'
import { detectDevice, formatMb, SAMPLE_RATE, SPEECH_MODELS, type Device, type FromWorker, type SpeechModel, type ToWorker } from '../../ai/models.ts'
import { segmentsFromParts, splitAtSilence, toMono, type PartResult } from '../../analysis/speech.ts'
import type { Archive, Project, Source } from '../../qdpx/model.ts'
import { formatTime, transcriptFromSegments } from '../../qdpx/transcripts.ts'
import { newId } from '../../store/commands.ts'
import { cmdAddTranscript } from '../../store/media.ts'
import type { Edit } from '../edit.tsx'

type Phase =
  | { k: 'config' }
  | { k: 'decoding' }
  | { k: 'download'; loaded: number; total: number }
  | { k: 'run'; doneSec: number; totalSec: number; startedAt: number; preview: string }
  | { k: 'error'; message: string }

const LANGS: { v: string | null; label: string }[] = [
  { v: 'spanish', label: tr('Spanish', 'Español') },
  { v: 'english', label: tr('English', 'Inglés') },
  { v: 'portuguese', label: tr('Portuguese', 'Portugués') },
  { v: null, label: tr('Detect', 'Detectar') },
]

async function decodeAudio(bytes: Uint8Array): Promise<Float32Array> {
  // The browser decodes it (mp3, m4a, wav, mp4…) and takes it to 16 kHz, which is what Whisper expects.
  const ctx = new AudioContext({ sampleRate: SAMPLE_RATE })
  try {
    const buf = await ctx.decodeAudioData(bytes.slice().buffer)
    return toMono(Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)))
  } finally {
    void ctx.close()
  }
}

export function Transcriber({ p, archive, source, edit, onClose }: { p: Project; archive: Archive; source: Source; edit: Edit; onClose: () => void }) {
  const [env, setEnv] = useState<{ device: Device; f16: boolean } | null>(null)
  const [modelId, setModelId] = useState<SpeechModel['id']>('small')
  const [lang, setLang] = useState<string | null>(tr('english', 'spanish'))
  const [phase, setPhase] = useState<Phase>({ k: 'config' })
  const worker = useRef<Worker | null>(null)
  // The transcription finishes minutes later: it is applied to the project as it is then, not as it was at the start.
  const latest = useRef({ p, edit })
  useEffect(() => {
    latest.current = { p, edit }
  })

  useEffect(() => {
    void detectDevice().then((d) => {
      setEnv(d)
      if (d.device === 'webgpu' && d.f16) setModelId('turbo')
    })
    return () => worker.current?.terminate()
  }, [])

  const available = (m: SpeechModel) => !!env && !!m.dtype[env.device] && (m.id !== 'turbo' || env.f16)
  const model = SPEECH_MODELS.find((m) => m.id === modelId)!

  const cancel = () => {
    worker.current?.terminate()
    worker.current = null
    setPhase({ k: 'config' })
  }

  const start = async () => {
    if (!env || !source.mediaFile?.zipEntry) return
    setPhase({ k: 'decoding' })
    let audio: Float32Array
    try {
      audio = await decodeAudio(await archive.read(source.mediaFile.zipEntry))
    } catch (e) {
      setPhase({ k: 'error', message: tr(`The audio in this file could not be read (${(e as Error).message}).`, `No se pudo leer el audio de este archivo (${(e as Error).message}).`) })
      return
    }
    const parts = splitAtSilence(audio, SAMPLE_RATE)
    const totalSec = audio.length / SAMPLE_RATE
    const results: PartResult[] = []
    const w = new Worker(new URL('../../ai/whisper.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    let startedAt = 0
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data
      if (m.type === 'download') setPhase({ k: 'download', loaded: m.loaded, total: m.total })
      else if (m.type === 'ready') {
        startedAt = performance.now()
        setPhase({ k: 'run', doneSec: 0, totalSec, startedAt, preview: '' })
      } else if (m.type === 'part') {
        results.push({ offsetSec: m.offsetSec, chunks: m.chunks })
        const part = parts[m.index]
        const preview = m.chunks.map((c) => c.text.trim()).join(' ')
        setPhase({ k: 'run', doneSec: part.end / SAMPLE_RATE, totalSec, startedAt, preview })
      } else if (m.type === 'done') {
        w.terminate()
        worker.current = null
        const segs = segmentsFromParts(results)
        if (!segs.length) {
          setPhase({ k: 'error', message: tr('The model did not recognize any speech in this audio.', 'El modelo no reconoció voz en este audio.') })
          return
        }
        const name = tr(`Automatic transcript (Whisper, ${model.label.toLowerCase()} quality)`, `Transcripción automática (Whisper, calidad ${model.label.toLowerCase()})`)
        const { p: now, edit: ed } = latest.current
        const cmd = cmdAddTranscript(now, source.id, transcriptFromSegments(newId(), name, segs), tr(`Transcribe with AI on this computer (${model.repo}) ${source.name}`, `Transcribir con IA en este computador (${model.repo}) ${source.name}`))
        if (cmd) ed.run(cmd)
        onClose()
      } else if (m.type === 'error') {
        w.terminate()
        worker.current = null
        setPhase({ k: 'error', message: tr(`The transcription failed: ${m.message}`, `La transcripción falló: ${m.message}`) })
      }
    }
    const msg: ToWorker = { type: 'run', repo: model.repo, device: env.device, dtype: model.dtype[env.device]!, language: lang, audio, parts }
    w.postMessage(msg, [audio.buffer])
  }

  const busy = phase.k === 'decoding' || phase.k === 'download' || phase.k === 'run'
  return (
    <div className="transcriber">
      <div className="transcriber-head">
        <AudioLines size={16} />
        <strong>{tr('Transcribe on this computer', 'Transcribir en este computador')}</strong>
        {!busy && (
          <button className="icon-btn tiny" title={tr('Close', 'Cerrar')} onClick={onClose}>
            <X size={14} />
          </button>
        )}
      </div>
      <p className="muted small">
        {tr(
          <>
            Turns speech into text on this computer: <strong>the audio never leaves it</strong>. Always check the result: it can get
            names and acronyms wrong, and it does not tell speakers apart.
          </>,
          <>
            Pasa la voz a texto en este computador: <strong>el audio no sale de aquí</strong>. Revisa siempre el resultado: puede
            equivocarse con nombres y siglas, y no distingue quién habla.
          </>,
        )}
      </p>

      {(phase.k === 'config' || phase.k === 'error') && (
        <>
          <p className="small transcriber-plan">
            {env ? (
              <>
                {tr(
                  <>
                    <strong>{model.label}</strong> quality, chosen for this computer. The first time it downloads about{' '}
                    {formatMb(model.mb[env.device] ?? 0)} and keeps it.
                  </>,
                  <>
                    Calidad <strong>{model.label.toLowerCase()}</strong>, elegida según este computador. La primera vez baja unos{' '}
                    {formatMb(model.mb[env.device] ?? 0)} y queda guardado.
                  </>,
                )}
                {env.device === 'wasm' && tr(' It may take longer than the length of the audio.', ' Puede tardar más que la duración del audio.')}
              </>
            ) : (
              tr('Checking the computer…', 'Revisando el computador…')
            )}
          </p>
          <details className="transcriber-more">
            <summary className="small">{tr('Another quality', 'Otra calidad')}</summary>
            <div className="quality">
              {SPEECH_MODELS.map((m) => (
                <label key={m.id} className={`quality-opt${modelId === m.id ? ' on' : ''}${available(m) ? '' : ' off'}`}>
                  <input type="radio" name="calidad" checked={modelId === m.id} disabled={!available(m)} onChange={() => setModelId(m.id)} />
                  <span className="q-label">{m.label}</span>
                  <span className="q-size muted small">{env && available(m) ? tr(`downloads ~${formatMb(m.mb[env.device]!)}`, `baja ~${formatMb(m.mb[env.device]!)}`) : tr('not available on this computer', 'no disponible en este computador')}</span>
                  <span className="q-hint muted small">{m.hint}</span>
                </label>
              ))}
            </div>
          </details>
          <div className="transcriber-row">
            <label className="small">
              {tr('Language', 'Idioma')}{' '}
              <select value={lang ?? ''} onChange={(e) => setLang(e.target.value || null)}>
                {LANGS.map((l) => (
                  <option key={l.label} value={l.v ?? ''}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
            <button className="primary small" disabled={!env || !available(model)} onClick={() => void start()}>
              {tr('Transcribe', 'Transcribir')}
            </button>
          </div>
          {phase.k === 'error' && <p className="small warn-text">{phase.message}</p>}
        </>
      )}

      {busy && (
        <div className="transcriber-progress">
          {phase.k === 'decoding' && <span className="small">{tr('Preparing the audio…', 'Preparando el audio…')}</span>}
          {phase.k === 'download' && (
            <>
              <span className="small">
                {tr('Preparing the transcription (only the first time):', 'Preparando la transcripción (solo la primera vez):')} {formatMb(Math.round(phase.loaded / 1e6))} {tr('of', 'de')}{' '}
                {formatMb(Math.max(1, Math.round(phase.total / 1e6)))}
              </span>
              <progress max={phase.total || 1} value={phase.loaded} />
            </>
          )}
          {phase.k === 'run' && <RunProgress phase={phase} />}
          <button className="ghost small" onClick={cancel}>
            {tr('Cancel', 'Cancelar')}
          </button>
          <span className="muted small">{tr('Keep this document open while it transcribes.', 'Mantén abierto este documento mientras transcribe.')}</span>
        </div>
      )}
    </div>
  )
}

function RunProgress({ phase }: { phase: Extract<Phase, { k: 'run' }> }) {
  const [now, setNow] = useState(() => performance.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(performance.now()), 1000)
    return () => window.clearInterval(t)
  }, [])
  const elapsed = (now - phase.startedAt) / 1000
  const eta = phase.doneSec > 0 ? (elapsed / phase.doneSec) * (phase.totalSec - phase.doneSec) : undefined
  return (
    <>
      <span className="small">
        {tr('Transcribing:', 'Transcribiendo:')} {formatTime(phase.doneSec * 1000)} {tr('of', 'de')} {formatTime(phase.totalSec * 1000)}
        {eta !== undefined && phase.doneSec < phase.totalSec ? tr(` · ~${formatTime(eta * 1000)} left`, ` · faltan ~${formatTime(eta * 1000)}`) : ''}
      </span>
      <progress max={phase.totalSec} value={phase.doneSec} />
      {phase.preview && <p className="transcriber-preview small">… {phase.preview}</p>}
    </>
  )
}
