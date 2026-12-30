import { describe, expect, it } from 'vitest'
import { segmentsFromParts, splitAtSilence, toMono } from './speech.ts'

/** Test audio: noise with silences at the given seconds (at 100 samples per second). */
function audio(seconds: number, silences: [number, number][], rate = 100): Float32Array {
  const a = new Float32Array(seconds * rate)
  for (let i = 0; i < a.length; i++) {
    const t = i / rate
    a[i] = silences.some(([s, e]) => t >= s && t < e) ? 0 : i % 2 ? 0.5 : -0.5
  }
  return a
}

describe('splitAtSilence', () => {
  it('does not cut a short audio', () => {
    expect(splitAtSilence(audio(20, []), 100)).toEqual([{ start: 0, end: 2000 }])
  })

  it('cuts at the silence between 18 and 28 s, and covers everything without gaps', () => {
    const rate = 100
    const parts = splitAtSilence(audio(70, [[23, 24], [47, 48.5]]), rate)
    expect(parts[0].start).toBe(0)
    expect(parts[0].end / rate).toBeGreaterThanOrEqual(23)
    expect(parts[0].end / rate).toBeLessThanOrEqual(24)
    for (let i = 1; i < parts.length; i++) expect(parts[i].start).toBe(parts[i - 1].end)
    expect(parts[parts.length - 1].end).toBe(70 * rate)
    expect(parts.every((p) => p.end - p.start <= 28 * rate)).toBe(true)
  })

  it('without silences it still cuts every 28 s at most', () => {
    const parts = splitAtSilence(audio(90, []), 100)
    expect(parts.every((p) => p.end - p.start <= 2800)).toBe(true)
    expect(parts.reduce((n, p) => n + p.end - p.start, 0)).toBe(9000)
  })
})

describe('segmentsFromParts', () => {
  it('adds the start of each part, joins consecutive phrases and cuts at the pauses', () => {
    const segs = segmentsFromParts([
      {
        offsetSec: 0,
        chunks: [
          { timestamp: [0, 2], text: ' ¿Cómo terminaste el semestre?' },
          { timestamp: [3.5, 6], text: ' Agotada.' },
          { timestamp: [6.2, 9], text: ' Corregí cien pruebas.' },
        ],
      },
      { offsetSec: 25, chunks: [{ timestamp: [0.5, 3], text: ' Mis colegas me ayudaron.' }] },
    ])
    expect(segs).toEqual([
      { startMs: 0, endMs: 2000, text: '¿Cómo terminaste el semestre?' },
      { startMs: 3500, endMs: 9000, text: 'Agotada. Corregí cien pruebas.' },
      { startMs: 25_500, endMs: 28_000, text: 'Mis colegas me ayudaron.' },
    ])
  })

  it('splits at the questions even if the pause is short (a likely change of speaker)', () => {
    const segs = segmentsFromParts([
      {
        offsetSec: 0,
        chunks: [
          { timestamp: [0, 2], text: ' Agotada, corregí cien pruebas.' },
          { timestamp: [2.4, 3.5], text: ' ¿Y alguien te ayudó?' },
          { timestamp: [3.9, 6], text: ' Mis colegas, sí.' },
          { timestamp: [6.1, 8], text: ' Nos repartimos los informes.' },
        ],
      },
    ])
    expect(segs.map((s) => s.text)).toEqual(['Agotada, corregí cien pruebas.', '¿Y alguien te ayudó?', 'Mis colegas, sí. Nos repartimos los informes.'])
  })

  it('also splits at English questions, which have no "¿"', () => {
    const segs = segmentsFromParts([
      {
        offsetSec: 0,
        chunks: [
          { timestamp: [0, 2], text: ' Exhausted, I graded a hundred tests.' },
          { timestamp: [2.4, 3.5], text: ' Did anyone help you?' },
          { timestamp: [3.9, 6], text: ' My colleagues did.' },
          { timestamp: [6.1, 8], text: ' We shared the reports.' },
        ],
      },
    ])
    expect(segs.map((s) => s.text)).toEqual(['Exhausted, I graded a hundred tests.', 'Did anyone help you?', 'My colleagues did. We shared the reports.'])
  })

  it('drops typical hallucinations and repetitions in a row', () => {
    const segs = segmentsFromParts([
      {
        offsetSec: 0,
        chunks: [
          { timestamp: [0, 2], text: ' Hola.' },
          { timestamp: [2, 3], text: ' Hola.' },
          { timestamp: [10, 12], text: ' Subtítulos realizados por la comunidad de Amara.org' },
          { timestamp: [12, null], text: ' ' },
        ],
      },
    ])
    expect(segs).toEqual([{ startMs: 0, endMs: 2000, text: 'Hola.' }])
    const en = segmentsFromParts([
      {
        offsetSec: 0,
        chunks: [
          { timestamp: [0, 2], text: ' Thank you for your time, Ana.' },
          { timestamp: [10, 12], text: ' Thanks for watching!' },
          { timestamp: [12, 13], text: ' Subtitles by the Amara.org community' },
          { timestamp: [13, 14], text: ' Thank you.' },
        ],
      },
    ])
    expect(en.map((s) => s.text)).toEqual(['Thank you for your time, Ana.'])
  })
})

it('toMono averages the channels', () => {
  expect([...toMono([new Float32Array([1, 0]), new Float32Array([0, 1])])]).toEqual([0.5, 0.5])
})
