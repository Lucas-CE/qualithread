import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { cmdAddSources, makeTextSource } from '../store/commands.ts'
import { applyOps } from '../store/ops.ts'
import { nameCandidates, pseudonymize, replacementChanges } from './pseudo.ts'

describe('pseudonymize texts', () => {
  it('replaces whole words ignoring accents and case, the longest name first', () => {
    const reps = [
      { term: 'Ana', by: '[Persona 1]' },
      { term: 'Ana María Ramírez', by: '[Persona 2]' },
      { term: 'Liceo San Bernardo', by: '[Liceo]' },
    ]
    expect(pseudonymize('ANA me dijo que Ana Maria  Ramirez trabaja en el liceo san bernardo; Anabel no.', reps)).toBe(
      '[Persona 1] me dijo que [Persona 2] trabaja en el [Liceo]; Anabel no.',
    )
    expect(replacementChanges('sin nombres', reps)).toEqual([])
    expect(pseudonymize('Ana', [{ term: '  ', by: 'x' }])).toBe('Ana')
  })

  it('suggests names: capitalized in the middle of the sentence, not at the start and not common words', () => {
    let p = newProject('x')
    const s = makeTextSource(
      {},
      'E1',
      'P: ¿Quién te ayudó?\nR: La Paula me cubrió. Paula es buena. También la tía Rosa Elena y el liceo de San Bernardo.\nR: En Lenguaje uso el lenguaje, el lenguaje, el lenguaje.',
    )
    p = applyOps(p, cmdAddSources([s])!.do)
    const terms = nameCandidates(p).map((c) => c.term)
    expect(terms).toEqual(expect.arrayContaining(['Paula', 'Rosa Elena', 'San Bernardo']))
    expect(terms).not.toContain('Lenguaje')
    expect(terms).not.toContain('También')
    expect(nameCandidates(p).find((c) => c.term === 'Paula')).toMatchObject({ count: 1, docs: 1 })
  })

  it('suggests names in English text: titles, "McDonald", "O’Brien", and not days, months or languages', () => {
    const s = makeTextSource(
      {},
      'E1',
      'Q: Who helped you?\nA: On Monday Mr. Smith covered for me. Then Dr. Lucy Hall called, and so did Karen McDonald and Sean O’Brien.\nA: I studied at the University of Chile until March, and I teach English. When Paula left, I cried.',
    )
    const p = applyOps(newProject('x'), cmdAddSources([s])!.do)
    const terms = nameCandidates(p).map((c) => c.term)
    expect(terms).toEqual(expect.arrayContaining(['Smith', 'Lucy Hall', 'Karen McDonald', 'Sean O’Brien', 'University of Chile', 'Paula']))
    for (const no of ['Monday', 'March', 'English', 'When', 'Then', 'Mr', 'Dr']) expect(terms).not.toContain(no)
    expect(pseudonymize('Sean O\'Brien and Sean O’Brien', [{ term: 'Sean O’Brien', by: '[Person 1]' }])).toBe('[Person 1] and [Person 1]')
  })

  it('suggests who speaks by name, not the role, and does not join two lines', () => {
    const s = makeTextSource({}, 'E1', 'Interview with Rosa\nInterviewer: And then?\nRosa: I rested on Sundays.\nInterviewer: Who helped?\nCarmen: My sister did.')
    const p = applyOps(newProject('x'), cmdAddSources([s])!.do)
    expect(nameCandidates(p).map((c) => c.term).sort()).toEqual(['Carmen', 'Rosa'])
  })
})
