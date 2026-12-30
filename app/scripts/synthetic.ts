// Synthetic project the size of a large thesis, to measure performance (not for content tests).
// Deterministic: the same seed always gives the same project. Its texts are in Spanish, like the real theses.

import { newProject, type Project } from '../src/qdpx/model.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateMemo, cmdCreateTextQuotation, cmdCreateVariable, cmdSetVariableValue, makeCode, makeTextSource, makeVariable } from '../src/store/commands.ts'
import { applyOps, type Command } from '../src/store/ops.ts'

export interface SyntheticSize {
  interviews: number
  wordsPerInterview: number
  categories: number
  codesPerCategory: number
  quotesPerInterview: number
}

/** A large thesis: 70 one-hour interviews (~9,000 words), 250 codes, ~7,000 quotes. */
export const LARGE: SyntheticSize = { interviews: 70, wordsPerInterview: 9000, categories: 25, codesPerCategory: 10, quotesPerInterview: 100 }

const WORDS =
  'la carga laboral docente es alta y el tiempo no alcanza para planificar las clases ni corregir pruebas en la casa los fines de semana porque el liderazgo directivo a veces apoya pero otras veces exige más papeles y la comunidad escolar espera resultados mientras los estudiantes llegan cansados y las familias trabajan todo el día entonces uno se siente solo aunque los colegas ayudan cuando pueden y la sala de profesores es un espacio de contención emocional donde se conversa sobre el estrés y el sentido de la vocación'.split(
    ' ',
  )

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

export function syntheticProject(size: SyntheticSize = LARGE, seed = 7): Project {
  const r = rng(seed)
  const pick = <T>(a: T[]) => a[Math.floor(r() * a.length)]
  let p = newProject(`Sintético ${size.interviews} entrevistas`)
  const run = (cmd: Command | null) => {
    if (cmd) p = applyOps(p, cmd.do)
  }

  // Documents: turns of interviewer and interviewee.
  const sources = []
  for (let i = 0; i < size.interviews; i++) {
    const parts: string[] = []
    let n = 0
    while (n < size.wordsPerInterview) {
      const len = 20 + Math.floor(r() * 120)
      const words = Array.from({ length: len }, () => pick(WORDS))
      parts.push(`${n === 0 || r() < 0.3 ? 'P' : 'R'}: ${words.join(' ')}.`)
      n += len
    }
    sources.push(makeTextSource({}, `Entrevista ${String(i + 1).padStart(2, '0')}`, parts.join('\n\n')))
  }
  run(cmdAddSources(sources))

  // Codebook: categories with subcodes.
  const codable: string[] = []
  for (let c = 0; c < size.categories; c++) {
    const cat = makeCode(`Categoría ${c + 1}`)
    cat.isCodable = false
    run(cmdCreateCode(cat))
    for (let k = 0; k < size.codesPerCategory; k++) {
      const code = makeCode(`Código ${c + 1}.${k + 1}`, cat.id)
      code.description = `Definición del código ${c + 1}.${k + 1}: incluye menciones a ${pick(WORDS)} y ${pick(WORDS)}.`
      run(cmdCreateCode(code))
      codable.push(code.id)
    }
  }

  // Quotes: passages of 1 to 4 sentences, with 1 to 3 codes (the most "popular" codes are used more).
  for (const s of sources) {
    const text = s.text!
    for (let q = 0; q < size.quotesPerInterview; q++) {
      const start = Math.floor(r() * (text.length - 800))
      const end = start + 80 + Math.floor(r() * 600)
      const k = 1 + Math.floor(r() * r() * 3)
      const ids = new Set<string>()
      while (ids.size < k) ids.add(codable[Math.floor(r() * r() * codable.length)])
      run(cmdCreateTextQuotation(p, {}, s.id, start, end, [...ids]))
    }
  }

  // Variables and memos.
  const zona = makeVariable('Zona')
  const sexo = makeVariable('Sexo')
  run(cmdCreateVariable(zona))
  run(cmdCreateVariable(sexo))
  for (const s of sources) {
    run(cmdSetVariableValue(p, s.id, zona.id, r() < 0.4 ? 'Rural' : 'Urbana'))
    run(cmdSetVariableValue(p, s.id, sexo.id, r() < 0.6 ? 'Mujer' : 'Hombre'))
  }
  for (let m = 0; m < 30; m++) {
    const memo = cmdCreateMemo({}, `Memo ${m + 1}`, pick(codable))
    run(memo)
    run({ label: '', do: [{ op: 'putNote', note: { ...p.notes[memo.noteId], text: Array.from({ length: 200 }, () => pick(WORDS)).join(' ') } }], undo: [] })
  }
  return p
}
