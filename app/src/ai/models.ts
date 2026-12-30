// Transcription models (Whisper by OpenAI, MIT license, converted to ONNX by the Hugging Face community).
// They run in the browser: the audio does not leave the computer. The model is downloaded the first time and kept.

import { locale, tr } from '../i18n.ts'

export type Device = 'webgpu' | 'wasm'

export interface SpeechModel {
  id: 'base' | 'small' | 'turbo'
  repo: string
  label: string
  /** what it is good for, in one line */
  hint: string
  /** quantization per file for each device; no entry = not offered on that device */
  dtype: Partial<Record<Device, Record<string, string>>>
  /** MB to download for each device */
  mb: Partial<Record<Device, number>>
}

export const SPEECH_MODELS: SpeechModel[] = [
  {
    id: 'base',
    repo: 'onnx-community/whisper-base',
    label: tr('Fast', 'Rápida'),
    hint: tr('To try it out or check clear audio. Makes more mistakes.', 'Para probar o revisar audios claros. Comete más errores.'),
    dtype: { wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' }, webgpu: { encoder_model: 'fp32', decoder_model_merged: 'q4' } },
    mb: { wasm: 80, webgpu: 210 },
  },
  {
    id: 'small',
    repo: 'onnx-community/whisper-small',
    label: tr('Good', 'Buena'),
    hint: tr('A balance between quality and time.', 'Equilibrio entre calidad y tiempo.'),
    dtype: { wasm: { encoder_model: 'q8', decoder_model_merged: 'q8' }, webgpu: { encoder_model: 'fp32', decoder_model_merged: 'q4' } },
    mb: { wasm: 250, webgpu: 590 },
  },
  {
    id: 'turbo',
    repo: 'onnx-community/whisper-large-v3-turbo',
    label: tr('Best', 'La mejor'),
    hint: tr('The most accurate.', 'La más precisa en español.'),
    dtype: { webgpu: { encoder_model: 'fp16', decoder_model_merged: 'q4' } },
    mb: { webgpu: 1610 },
  },
]

export function formatMb(mb: number): string {
  return mb >= 1000 ? `${(mb / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} GB` : `${mb} MB`
}

/** Is there WebGPU with fp16 (what the "Best" model needs)? */
export async function detectDevice(): Promise<{ device: Device; f16: boolean }> {
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<{ features: Set<string> } | null> } }).gpu
  try {
    const adapter = gpu ? await gpu.requestAdapter() : null
    if (adapter) return { device: 'webgpu', f16: adapter.features.has('shader-f16') }
  } catch {
    // no WebGPU
  }
  return { device: 'wasm', f16: false }
}

/** Messages between the page and the worker. */
export type ToWorker = {
  type: 'run'
  repo: string
  device: Device
  dtype: Record<string, string>
  language: string | null
  audio: Float32Array
  /** samples [start, end) of each part, at 16 kHz */
  parts: { start: number; end: number }[]
}

export type FromWorker =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'part'; index: number; offsetSec: number; chunks: { timestamp: [number, number | null]; text: string }[] }
  | { type: 'done' }
  | { type: 'error'; message: string }

export const SAMPLE_RATE = 16_000

/**
 * Model to compare texts by meaning (suggest codes): multilingual and small. MIT, by intfloat; ONNX version by
 * Xenova. With a graphics card (WebGPU) it runs much faster; if not, on the processor with WASM (quantized).
 */
export const EMBED_MODEL = { repo: 'Xenova/multilingual-e5-small', dtype: 'q8' as const, mb: 118 }

export type EmbedDtype = 'q8' | 'fp16' | 'fp32'
export interface EmbedRuntime {
  device: Device
  dtype: EmbedDtype
}
/** ONNX file and MB to download for each variant */
export const EMBED_FILES: Record<EmbedDtype, { file: string; mb: number }> = {
  q8: { file: 'model_quantized.onnx', mb: 118 },
  fp16: { file: 'model_fp16.onnx', mb: 235 },
  fp32: { file: 'model.onnx', mb: 470 },
}
export const EMBED_CPU: EmbedRuntime = { device: 'wasm', dtype: 'q8' }

/** e5 asks for a prefix; to compare texts with each other (a symmetric task) "query: " is used on both sides. */
export function embedInput(text: string): string {
  return `query: ${text.replace(/\s+/g, ' ').trim()}`
}

export type ToEmbedder = { type: 'embed'; id: number; texts: string[]; runtime: EmbedRuntime }
export type FromEmbedder =
  | { type: 'download'; loaded: number; total: number }
  | { type: 'vectors'; id: number; dim: number; data: Float32Array }
  | { type: 'error'; id: number; message: string }
