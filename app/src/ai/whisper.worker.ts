// Transcription worker: loads Whisper (transformers.js) and transcribes the audio part by part, reporting its
// progress. Everything happens on this computer; only the model is downloaded (the first time).

import { pipeline, type ProgressInfo } from '@huggingface/transformers'
import { SAMPLE_RATE, type FromWorker, type ToWorker } from './models.ts'

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { timestamp: [number, number | null]; text: string }[] }>

const post = (m: FromWorker) => self.postMessage(m)

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const m = e.data
  if (m.type !== 'run') return
  try {
    const files = new Map<string, { loaded: number; total: number }>()
    const asr = (await pipeline('automatic-speech-recognition', m.repo, {
      device: m.device,
      dtype: m.dtype as never,
      progress_callback: (p: ProgressInfo) => {
        if (p.status !== 'progress') return
        files.set(p.file, { loaded: p.loaded, total: p.total })
        let loaded = 0
        let total = 0
        for (const f of files.values()) {
          loaded += f.loaded
          total += f.total
        }
        post({ type: 'download', loaded, total })
      },
    })) as unknown as Asr
    post({ type: 'ready' })
    for (let i = 0; i < m.parts.length; i++) {
      const { start, end } = m.parts[i]
      const out = await asr(m.audio.subarray(start, end), {
        return_timestamps: true,
        ...(m.language ? { language: m.language, task: 'transcribe' } : {}),
      })
      post({ type: 'part', index: i, offsetSec: start / SAMPLE_RATE, chunks: out.chunks ?? [{ timestamp: [0, (end - start) / SAMPLE_RATE], text: out.text }] })
    }
    post({ type: 'done' })
  } catch (err) {
    post({ type: 'error', message: (err as Error)?.message ?? String(err) })
  }
}
