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
    const same = ['Entrevista_1.txt', 'Entrevista_con_una_persona.txt', 'Interviewer notes.txt', 'Entrevista 2 - 2026.docx']
    expect(same.map((name) => docLabel({ name }))).toEqual(same.map((n) => n.replace(/\.\w+$/, '')))
    expect(['Entrevista_3_Rosa.txt', 'Entrevista 4 Ana.docx', 'Entrevista: Luis', 'Entrevista n° 5 – Eva, 40'].map((name) => docLabel({ name }))).toEqual(['Rosa', 'Ana', 'Luis', 'Eva, 40'])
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

describe('what the review of the new screens found', () => {
  const wait = () => new Promise((r) => setTimeout(r, 3))

  it('pseudonyms reach a name half in bold, keep the footnotes whole and change the name of the project', () => {
    const t = setup()
    t.go(cmdUpdateFinding(t.p, t.f, { explanation: 'Dijo **Ana** Rojas[^Charla con Ana Rojas, 2020] que *sí*.' }))
    const before = t.p
    const named = { ...t.p, name: 'Por qué se fue Ana Rojas' }
    const c = cmdPseudonymize(named, [{ term: 'Ana Rojas', by: '[Persona 1]' }])!
    const p = applyOps(named, c.do)
    expect(parseText(findingOf(p, t.f)!.explanation)[0].inline).toEqual([
      { t: 'text', text: 'Dijo ' },
      { t: 'text', text: '[Persona 1]', b: true },
      { t: 'note', text: 'Charla con [Persona 1], 2020' },
      { t: 'text', text: ' que ' },
      { t: 'text', text: 'sí', i: true },
      { t: 'text', text: '.' },
    ])
    expect(p.name).toBe('Por qué se fue [Persona 1]')
    expect(JSON.stringify(p)).not.toContain('Rojas')
    expect(applyOps(p, c.undo).name).toBe(named.name)
    expect(findingOf(applyOps(p, c.undo), t.f)!.explanation).toBe(findingOf(before, t.f)!.explanation)
  })

  it('undoing keeps the order of the findings and of their phrases, also after saving', async () => {
    const t = setup()
    await wait()
    const b = cmdCreateFinding({}, 'Otro', { support: [t.q1, t.q2] })!
    t.go(b)
    const order = () => [chapterOf(t.p).map((x) => x.id), findingOf(t.p, b.noteId)!.support]
    const was = order()
    for (const make of [() => cmdDeleteStudyNote(t.p, t.f)!, () => cmdDeleteQuotation(t.p, t.q1)!, () => cmdSetStance(t.p, b.noteId, [t.q1], null)!]) {
      const c = make()
      t.go(c)
      t.go({ ...c, do: c.undo })
      expect(order(), c.label).toEqual(was)
    }
    const db = nodeDb()
    await saveProject(db, t.p, 'x')
    const c = cmdDeleteQuotation(t.p, t.q1)!
    await undo(db, await run(db, t.p, c), c)
    expect(findingOf((await loadProject(db)).project, b.noteId)!.support).toEqual(was[1])
  })

  it('bringing in other work hides nothing: a second method text, new phrases and other claims', () => {
    const t = setup()
    t.go(cmdWriteSection(t.p, {}, METHOD, { text: 'El mío' }))
    const other = setup()
    other.go(cmdWriteSection(other.p, {}, METHOD, { text: 'El de ella' }))
    const both = applyOps(t.p, planMerge(t.p, other.p, { otherName: 'Otra' }).command.do)
    expect(JSON.stringify(chapterDoc(both))).toContain('El mío')
    expect(JSON.stringify(chapterDoc(both))).toContain('El de ella')

    // The same finding on both sides, changed on the other.
    let copy = t.p
    const q = cmdCreateTextQuotation(copy, {}, t.s.id, 4, 15, [])
    for (const c of [q, () => cmdSetStance(copy, t.f, [q.quotationId], 'against')!, () => cmdUpdateFinding(copy, t.f, { claim: 'Es otra cosa' })!]) copy = applyOps(copy, (typeof c === 'function' ? c() : c).do)
    const plan = planMerge(t.p, copy, { otherName: 'Otra' })
    const p = applyOps(t.p, plan.command.do)
    expect(findingOf(p, t.f)!.against).toContain(q.quotationId)
    expect(findingOf(p, t.f)!.claim).toBe('Es compañía')
    expect(plan.summary.conflictos.join()).toContain('Es otra cosa')
    expect(findingOf(applyOps(p, plan.command.undo), t.f)).toEqual(findingOf(t.p, t.f))
  })

  it('any mix of bold and italics reads back the same', () => {
    let seed = 7
    const pick = <T>(list: T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length]
    const see = (ps: ReturnType<typeof parseText>) => ps.map((x) => [x.kind, x.inline.flatMap((y) => (y.t === 'text' ? [...y.text].filter((c) => c.trim()).map((c) => c + (y.b ? 'b' : '') + (y.i ? 'i' : '')) : [JSON.stringify(y)]))])
    for (let n = 0; n < 4000; n++) {
      const inline = Array.from({ length: 1 + (n % 5) }, () =>
        pick([0, 0, 0, 1, 2]) === 1
          ? { t: 'note' as const, text: pick(['ibid.', 'a ] b', 'c\\', '[x]']) }
          : { t: 'text' as const, text: pick(['x', 'hola ', ' y', 'C:\\', '*', '**', '[', '{{a}}', '[^z]', 'a * b', '\\*', '> q', '## t', 'fin.']), ...(pick([0, 1]) ? { b: true } : {}), ...(pick([0, 1]) ? { i: true } : {}) },
      )
      const text = writeText([{ kind: 'p', inline }])
      expect(see(parseText(text)), JSON.stringify(inline)).toEqual(see(inline.some((x) => x.text.trim()) ? [{ kind: 'p', inline }] : []))
    }
  })

  it('a phrase that does not fit still does not fit after exporting, with ids that are not guids', async () => {
    const t = setup()
    t.go(cmdUpdateFinding(t.p, t.f, { explanation: 'Uno', placed: [{ q: t.q2, after: 1 }] }))
    const p: Project = JSON.parse(JSON.stringify(t.p).replaceAll(t.q2, 'quote_7').replaceAll(t.f, 'finding_1'))
    const method = cmdWriteSection(p, {}, METHOD, { text: 'Antes decía {{before:finding_1}}.' })!
    const back = (await importRefiQda({ fileName: 'x.qdpx', data: (await exportQdpx(applyOps(p, method.do), { has: () => false, read: async () => new Uint8Array() })).bytes.slice().buffer })).project
    const f = findingsOf(back)[0]
    expect([f.support.length, f.against.length, f.placed.length]).toEqual([1, 1, 1])
    expect(chapterOf(back).find((x) => x.kind === 'method')!.note!.text).toContain(f.id)
  })
})
