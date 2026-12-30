// Vector worker: loads the model that compares texts (downloads it the first time) and returns one normalized
// vector per text. Everything happens on this computer.

import { pipeline, type FeatureExtractionPipeline, type ProgressInfo } from '@huggingface/transformers'
import { EMBED_MODEL, embedInput, type EmbedRuntime, type FromEmbedder, type ToEmbedder } from './models.ts'

const post = (m: FromEmbedder, transfer: Transferable[] = []) => self.postMessage(m, { transfer })
let extractor: Promise<FeatureExtractionPipeline> | null = null

function load(runtime: EmbedRuntime) {
  const files = new Map<string, { loaded: number; total: number }>()
  return pipeline('feature-extraction', EMBED_MODEL.repo, {
    device: runtime.device,
    dtype: runtime.dtype,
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
  })
}

self.onmessage = async (e: MessageEvent<ToEmbedder>) => {
  const m = e.data
  if (m.type !== 'embed') return
  try {
    extractor ??= load(m.runtime)
    const run = await extractor
    const out = await run(m.texts.map(embedInput), { pooling: 'mean', normalize: true })
    const data = new Float32Array(out.data as Float32Array)
    post({ type: 'vectors', id: m.id, dim: out.dims[1], data }, [data.buffer])
  } catch (err) {
    extractor = null
    post({ type: 'error', id: m.id, message: (err as Error)?.message ?? String(err) })
  }
}
