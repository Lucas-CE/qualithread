import { describe, expect, it } from 'vitest'
import { chapterDoc, keepPlaces, methodDraft, parseText, whoSays, writeText } from '../analysis/chapter.ts'
import { docx } from '../analysis/office.ts'
import { buildDemoProject } from '../demo/demoProject.ts'
import { exportQdpx, verifyExport } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject, type Project } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateTextQuotation, cmdDeleteQuotation, makeTextSource } from './commands.ts'
import { applyOps, type Command } from './ops.ts'
import { loadProject, saveProject } from './persist.ts'
import { planMerge } from './merge.ts'
import { cmdPseudonymize } from './pseudo.ts'
import {
  askingSpeakers, beliefOf, chapterOf, cmdAddSection, cmdAddSubquestion, cmdCreateFinding, cmdDeleteStudyNote, cmdSetBelief, cmdSetOrder, cmdSetQuestion,
  cmdSetStance, cmdStartStudy, cmdUpdateFinding, cmdWriteSection, docLabel, findingOf, findingsOf, METHOD, pendingAgainst, peopleOf, plainNotes, questionOf,
  splitSources, statusOf, studyData, studyOf, subquestionsOf,
} from './study.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const TEXT = 'P: ¿Cómo estás?\nR: Almuerzo con Paula todos los días.\nP: ¿Y el trabajo?\nR: Compartimos las guías.'
function setup() {
  let p: Project = newProject('Study')
  const go = (c: Command | null) => {
    if (!c) throw new Error('null command')
    p = applyOps(p, c.do)
  }
  const s = makeTextSource({}, 'Entrevista 01 — Ana, Ciencias.docx', TEXT)
  go(cmdAddSources([s]))
  const quote = (t: string) => {
    const c = cmdCreateTextQuotation(p, {}, s.id, TEXT.indexOf(t), TEXT.indexOf(t) + t.length, [])
    go(c)
    return c.quotationId
  }
  go(cmdStartStudy({}, '¿Por qué siguen?', 'Por "Paula" \\ y la plata.'))
  const q1 = quote('Almuerzo con Paula todos los días.')
  const q2 = quote('Compartimos las guías.')
  const sub = cmdAddSubquestion({}, '¿Qué los sostiene?')!
  go(sub)
  const f = cmdCreateFinding({}, 'Es compañía', { questionId: sub.noteId, support: [q1] })!
  go(f)
  go(cmdSetStance(p, f.noteId, [q2], 'against'))
  return { get p() { return p }, go, s, q1, q2, f: f.noteId, sub: sub.noteId }
}

describe('question and findings', () => {
  it('keeps phrases for and against, and its state says what is missing', () => {
    const t = setup()
    const f = () => findingOf(t.p, t.f)!
    expect([f().support, f().against, f().questionId]).toEqual([[t.q1], [t.q2], t.sub])
    expect(statusOf(f())).toBe('unexplained')
    t.go(cmdUpdateFinding(t.p, t.f, { explanation: 'Uno.\n\nDos.' }))
    expect(statusOf(f())).toBe('against')
    expect(pendingAgainst(f())).toEqual([t.q2])
    t.go(cmdUpdateFinding(t.p, t.f, { reasons: { [t.q2]: 'Habla de otra cosa' } }))
    expect(pendingAgainst(f())).toEqual([])
    t.go(cmdSetStance(t.p, t.f, [t.q2], null))
    expect([f().against, f().reasons, statusOf(f())]).toEqual([[], {}, 'review'])
    expect(whoSays(t.p, f()).map((x) => [x.name, x.stand])).toEqual([['Ana', 'support']])
  })

  it('saves and undoes like everything else, and survives the .qdpx', async () => {
    const t = setup()
    t.go(cmdUpdateFinding(t.p, t.f, { explanation: 'Con *ánimo*.', placed: [{ q: t.q1, after: 1 }], reasons: { [t.q2]: 'No va' } }))
    const db = nodeDb()
    await saveProject(db, t.p, 'x')
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(t.p))
    for (const cmd of [cmdSetStance(t.p, t.f, [t.q1], 'against'), cmdSetStance(t.p, t.f, [t.q2], null), cmdDeleteStudyNote(t.p, t.f), cmdSetQuestion(t.p, {}, 'Otra', 'era amplia'), cmdWriteSection(t.p, {}, METHOD, { text: 'x' }), cmdDeleteQuotation(t.p, t.q2)]) {
      const after = await run(db, t.p, cmd)
      expect(snapshot(after)).not.toEqual(snapshot(t.p))
      const back = await undo(db, after, cmd!)
      expect(snapshot(back)).toEqual(snapshot(t.p))
      expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(t.p))
    }
    const none = { has: () => false, read: async () => new Uint8Array() }
    const out = await exportQdpx(t.p, none)
    expect((await verifyExport(t.p, out.bytes)).problems).toEqual([])
    const again = (await importRefiQda({ fileName: 'x.qdpx', data: out.bytes.slice().buffer })).project
    expect(findingsOf(again)).toEqual(findingsOf(t.p))
    expect([questionOf(again), beliefOf(again), subquestionsOf(again).length]).toEqual([questionOf(t.p), beliefOf(t.p), 1])
    expect(plainNotes(again)).toEqual([])
  })

  it('a deleted phrase leaves the finding, and comes back with undo', () => {
    const t = setup()
    const cmd = cmdDeleteQuotation(t.p, t.q2)!
    const gone = applyOps(t.p, cmd.do)
    expect(findingOf(gone, t.f)!.against).toEqual([])
    expect(findingOf(applyOps(gone, cmd.undo), t.f)!.against).toEqual([t.q2])
  })

  it('remembers how the question and a finding changed; the prior belief is written once', () => {
    const t = setup()
    t.go(cmdSetQuestion(t.p, {}, '¿Qué hace que sigan?', 'era muy amplia'))
    expect(studyOf(t.p)!.data.versions.map((v) => [v.text, v.why])).toEqual([['¿Por qué siguen?', undefined], ['¿Qué hace que sigan?', 'era muy amplia']])
    expect(cmdSetBelief(t.p, {}, 'otra cosa')).toBeNull()
    t.go(cmdUpdateFinding(t.p, t.f, { claim: 'Es sobre todo compañía' }))
    // Right after writing it, it is still the same version.
    expect(findingOf(t.p, t.f)!.versions.map((v) => v.text)).toEqual(['Es sobre todo compañía'])
  })

  it('orders the chapter and puts what is new at the end', () => {
    const t = setup()
    const extra = cmdAddSection({}, 'Conclusión')!
    t.go(extra)
    expect(chapterOf(t.p).map((x) => x.id)).toEqual([METHOD, t.f, extra.noteId])
    t.go(cmdSetOrder(t.p, {}, [t.f, METHOD]))
    expect(chapterOf(t.p).map((x) => x.id)).toEqual([t.f, METHOD, extra.noteId])
  })

  it('pseudonyms reach the versions and the reasons without breaking them', () => {
    const t = setup()
    t.go(cmdUpdateFinding(t.p, t.f, { reasons: { [t.q2]: 'Paula no sale' } }))
    t.go(cmdPseudonymize(t.p, [{ term: 'Paula', by: '"P" \\1' } as never]))
    expect(findingOf(t.p, t.f)!.reasons[t.q2]).not.toContain('Paula')
    expect(beliefOf(t.p)!.text).not.toContain('Paula')
    expect(findingOf(t.p, t.f)!.support).toEqual([t.q1])
  })

  it('ignores data that is broken or from elsewhere', () => {
    const note = (description: string) => ({ id: 'a', name: 'n', text: '', description, targetIds: [] })
    expect(studyData(note('x\nqualithread:{"kind":"finding"'))).toBeUndefined()
    expect(studyData(note('x\nqualithread:{"kind":"other"}'))).toBeUndefined()
    expect(studyData(note('x\nqualithread:{"kind":"finding","against":[1,"q"],"placed":[{"q":2}],"versions":"no","reasons":[]}'))).toEqual({ kind: 'finding', against: ['q'], placed: [], versions: [], reasons: {} })
  })

  it("brings another coder's findings with their phrases, and keeps this project's question", () => {
    const t = setup()
    const other = setup()
    const cmd = planMerge(t.p, other.p, { otherName: 'Otro' }).command
    const p = applyOps(t.p, cmd.do)
    const brought = findingsOf(p).find((f) => f.id !== t.f)!
    expect([brought.support.length, brought.against.length]).toEqual([1, 1])
    expect(brought.against.every((q) => p.selections[q])).toBe(true)
    expect(Object.values(p.notes).filter((n) => studyData(n)?.kind === 'study')).toHaveLength(1)
  })
})

describe('interviews and people', () => {
  it('names them as people do and knows who asks', () => {
    const t = setup()
    expect(docLabel(t.s)).toBe('Ana, Ciencias')
    expect([docLabel({ name: 'Interview 3: Rosa.txt' }), docLabel({ name: 'Entrevista 2' }), docLabel({ name: '2026 report.pdf' })]).toEqual(['Rosa', 'Entrevista 2', '2026 report'])
    expect([...askingSpeakers(t.s)]).toEqual(['P'])
    expect([...peopleOf(t.p).values()]).toEqual(['Ana'])
    const demo = splitSources(buildDemoProject('es'))
    expect([demo.interviews.length, demo.others.length]).toEqual([8, 2])
  })
})

describe('written text', () => {
  it('reads back exactly what it writes', () => {
    for (const s of ['Uno **dos** *tres* ***cuatro***.\n\n## Título\n\n> Un libro[^Pérez, 2020 \\] p. 3].\n\nHay {{interviews}}.', '2 \\* 3 y \\[^no] y \\{{x}}', 'a\nb', '\\## no es título', 'C:\\carpeta'])
      expect(writeText(parseText(s))).toBe(s)
    expect(parseText('un * suelto y otro')[0].inline).toEqual([{ t: 'text', text: 'un * suelto y otro' }])
    expect(parseText('a **b')[0].inline).toEqual([{ t: 'text', text: 'a **b' }])
  })

  it('keeps each phrase next to its paragraph when the text changes', () => {
    const placed = [{ q: 'x', after: 1 }, { q: 'y', after: 2 }]
    expect(keepPlaces('A\n\nB', 'A\n\nNuevo\n\nB', placed)).toEqual([{ q: 'x', after: 1 }, { q: 'y', after: 3 }])
    expect(keepPlaces('A\n\nB', '', placed)).toEqual([{ q: 'x', after: 0 }, { q: 'y', after: 0 }])
  })

  it('makes the chapter for Word, with footnotes and the phrases left out', async () => {
    const t = setup()
    t.go(cmdUpdateFinding(t.p, t.f, { explanation: 'Uno[^Una nota].', placed: [{ q: t.q1, after: 1 }], reasons: { [t.q2]: 'Otra cosa' } }))
    const doc = chapterDoc(t.p)
    const text = JSON.stringify(doc)
    for (const x of ['1. Es compañía', 'Almuerzo con Paula', 'Ana, Ciencias · ', 'Una nota', 'Otra cosa']) expect(text).toContain(x)
    expect(text).not.toContain('{{')
    const { default: JSZip } = await import('jszip')
    const z = await JSZip.loadAsync(await docx(doc))
    expect(await z.file('word/footnotes.xml')!.async('string')).toContain('Una nota')
    expect(methodDraft(t.p)).toContain('{{belief}}')
  })
})
