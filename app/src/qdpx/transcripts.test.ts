import { describe, expect, it } from 'vitest'
import { formatTime, parseTime, parseTimedText, positionAt, spanAt, textBetween, timeAt, transcriptFromSegments } from './transcripts.ts'

describe('timestamps', () => {
  it('reads the common formats', () => {
    expect(parseTime('00:01:02,500')).toBe(62_500)
    expect(parseTime('1:02:03.4')).toBe(3_723_400)
    expect(parseTime('02:03')).toBe(123_000)
    expect(parseTime('[00:12]')).toBe(12_000)
    expect(parseTime('hola')).toBeUndefined()
    expect(parseTime('00:61')).toBeUndefined()
  })
  it('writes minutes and hours', () => {
    expect(formatTime(83_450)).toBe('1:23')
    expect(formatTime(3_723_000)).toBe('1:02:03')
  })
})

describe('parseTimedText', () => {
  it('reads SRT', () => {
    const srt = '1\n00:00:01,000 --> 00:00:04,000\nHola, ¿cómo estás?\n\n2\n00:00:04,500 --> 00:00:09,000\nBien, gracias.\nCansada.\n'
    expect(parseTimedText(srt)).toEqual([
      { startMs: 1000, endMs: 4000, text: 'Hola, ¿cómo estás?' },
      { startMs: 4500, endMs: 9000, text: 'Bien, gracias. Cansada.' },
    ])
  })

  it('reads WebVTT with voices (Teams/Zoom) and joins consecutive segments by the same person', () => {
    const vtt = [
      'WEBVTT',
      '',
      'NOTE generado por la plataforma',
      '',
      '00:00:01.000 --> 00:00:03.000',
      '<v Entrevistadora>¿Cómo es una semana normal?</v>',
      '',
      '00:00:03.500 --> 00:00:06.000',
      '<v Carolina>Parte el domingo,</v>',
      '',
      '00:00:06.000 --> 00:00:08.000',
      '<v Carolina>planificando.</v>',
    ].join('\n')
    expect(parseTimedText(vtt)).toEqual([
      { startMs: 1000, endMs: 3000, text: 'Entrevistadora: ¿Cómo es una semana normal?' },
      { startMs: 3500, endMs: 8000, text: 'Carolina: Parte el domingo, planificando.' },
    ])
  })

  it('reads text with the timestamp at the start of each turn', () => {
    const txt = '[00:00:05] P: ¿Cómo estás?\n[00:00:09] R: Cansada,\nmuy cansada.\n(00:01:10) P: ¿Por qué?\n'
    expect(parseTimedText(txt)).toEqual([
      { startMs: 5000, endMs: 9000, text: 'P: ¿Cómo estás?' },
      { startMs: 9000, endMs: 70_000, text: 'R: Cansada,\nmuy cansada.' },
      { startMs: 70_000, endMs: undefined, text: 'P: ¿Por qué?' },
    ])
  })

  it('a text without times (or with one loose time) is not synced', () => {
    expect(parseTimedText('P: ¿Cómo estás?\nR: Bien.')).toEqual([])
    expect(parseTimedText('10:30 llegué a la escuela.\nY me quedé hasta tarde.')).toEqual([])
  })
})

describe('synchronization', () => {
  const t = transcriptFromSegments('t', 'Transcripción', [
    { startMs: 1000, endMs: 4000, text: 'Hola.' },
    { startMs: 5000, endMs: 9000, text: 'Bien, gracias.' },
  ])

  it('builds the text with a point at the start of each segment and another at the end', () => {
    expect(t.text).toBe('Hola.\n\nBien, gracias.')
    expect(t.syncPoints.map((p) => [p.position, p.timeMs])).toEqual([
      [0, 1000],
      [7, 5000],
      [21, 9000],
    ])
  })

  it('interpolates the time of a position', () => {
    expect(timeAt(t, 0)).toBe(1000)
    expect(timeAt(t, 7)).toBe(5000)
    expect(timeAt(t, 14)).toBe(7000)
    expect(timeAt(t, 99)).toBe(9000)
    expect(timeAt({ ...t, syncPoints: [] }, 3)).toBeUndefined()
  })

  it('finds the position of the text heard at a given time (the inverse of timeAt)', () => {
    expect(positionAt(t, 0)).toBe(0)
    expect(positionAt(t, 5000)).toBe(7)
    expect(positionAt(t, 7000)).toBe(14)
    expect(positionAt(t, 99_000)).toBe(21)
    expect(positionAt({ ...t, syncPoints: [] }, 3000)).toBeUndefined()
  })

  it('takes the text of a stretch of time in whole words', () => {
    expect(textBetween(t, 5000, 9000)).toBe('Bien, gracias.')
    expect(textBetween(t, 7000, 9000)).toBe('gracias.')
    expect(textBetween(t, 0, 3000)).toBe('Hola.')
    expect(textBetween(t, 0, 9000)).toBe('Hola. Bien, gracias.')
    expect(textBetween(t, 9500, 12_000)).toBe('')
    expect(textBetween({ ...t, syncPoints: [] }, 0, 9000)).toBe('')
  })

  it('finds the segment being heard', () => {
    expect(spanAt(t, 500)).toBeUndefined()
    expect(spanAt(t, 2000)).toEqual({ start: 0, end: 7 })
    expect(spanAt(t, 6000)).toEqual({ start: 7, end: 21 })
    expect(spanAt(t, 9500)).toBeUndefined()
  })
})
