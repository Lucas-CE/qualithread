import { describe, expect, it } from 'vitest'
import { agreement, codersOf } from '../analysis/agreement.ts'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject, type Anchor, type Project } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateMemo, cmdCreateQuotation, cmdUpdateCode, makeCode, makeTextSource, newId } from './commands.ts'
import { historyKind } from '../analysis/history.ts'
import { mergeIsEmpty, planMerge, relinkFiles } from './merge.ts'
import { applyOps, type Command } from './ops.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const mem = (p: Project, cmd: Command | null) => applyOps(p, cmd!.do)
const T1 = 'La carga laboral es alta. El director no ayuda. Mis colegas me apoyan.'
const T2 = 'Sin colegas no hay equipo. La carga es mucha.'

/** The PhD student's project: two interviews, "Carga" and "Relaciones › Apoyo", a quote without an author. */
function base() {
  let p = newProject('Tesis')
  const d1 = makeTextSource({}, 'Entrevista 1', T1)
  const d2 = makeTextSource({}, 'Entrevista 2', T2)
  p = mem(p, cmdAddSources([d1, d2]))
  const carga = makeCode('Carga')
  const rel = makeCode('Relaciones')
  rel.isCodable = false
  const apoyo = makeCode('Apoyo', rel.id)
  for (const c of [carga, rel, apoyo]) p = mem(p, cmdCreateCode(c))
  const at = (text: string, src = d1): Anchor => {
    const s = (src.text ?? '').indexOf(text)
    return { kind: 'text', start: s, end: s + text.length }
  }
  const shared = cmdCreateQuotation(p, {}, d1.id, at('La carga laboral es alta.'), 'La carga laboral es alta.', [carga.id])
  p = mem(p, shared)
  return { p, d1, d2, carga, rel, apoyo, at, shared: shared.quotationId }
}

/** The advisor's copy: starts from the same project (same GUIDs) and codes on their own. */
function director(b: ReturnType<typeof base>) {
  let o: Project = structuredClone(b.p)
  const dir = { id: newId(), name: 'Director' }
  o = { ...o, users: { ...o.users, [dir.id]: dir } }
  const ctx = { userId: dir.id }
  // Codes the same shared quote with the same code ("predefined quotes" mode).
  const c1 = { id: newId(), codeId: b.carga.id, selectionId: b.shared, createdBy: dir.id }
  o = applyOps(o, [{ op: 'putCoding', c: c1 }])
  // Quotes of their own: one that matches "Mis colegas me apoyan." and a longer one.
  const nuevo = makeCode('Conflicto', b.rel.id)
  o = mem(o, cmdCreateCode(nuevo))
  const q1 = cmdCreateQuotation(o, ctx, b.d1.id, b.at('Mis colegas me apoyan.'), 'Mis colegas me apoyan.', [b.apoyo.id])
  o = mem(o, q1)
  const q2 = cmdCreateQuotation(o, ctx, b.d1.id, b.at('El director no ayuda. Mis colegas'), 'El director no ayuda. Mis colegas', [nuevo.id])
  o = mem(o, q2)
  const memo = cmdCreateMemo(ctx, 'Dudas del director', q2.quotationId)
  o = mem(o, memo)
  o = mem(o, cmdUpdateCode(o, b.carga.id, { description: 'Definición del director' }))
  return { o, dir, nuevo, q1: q1.quotationId, q2: q2.quotationId, memo: memo.noteId }
}

describe('bring in the work of another coder', () => {
  it('matches by GUID, keeps the author, is saved and can be undone in one step', async () => {
    const b = base()
    const d = director(b)
    const db = nodeDb()
    await saveProject(db, b.p, 'tesis')

    const plan = planMerge(b.p, d.o, { otherName: 'no se usa', ownName: 'Doctorando' }, 'director.qdpx')
    const s = plan.summary
    expect(s.documentos).toEqual({ porGuid: 2, porTexto: 0, nuevos: 0 })
    expect(s.codigos).toEqual({ porGuid: 3, porRuta: 0, nuevos: 1 })
    expect(s.citas).toEqual({ nuevas: 2, yaEstaban: 1 })
    // The shared coding was already there; the advisor's on the same quote is new (another author).
    expect(s.codificaciones).toEqual({ nuevas: 3, yaEstaban: 1 })
    expect(s.memos).toEqual({ nuevos: 1, yaEstaban: 0 })
    expect(s.porCodificador).toEqual([{ name: 'Director', n: 3, nuevo: true }])
    expect(s.propiasSinAutor).toBe(1)
    expect(s.otrasSinAutor).toBe(0)
    expect(s.conflictos).toEqual(['The definition of “Carga” is different in the other file: this project\'s is kept.'])
    expect(plan.command.label).toBe('Bring in the work of Director from director.qdpx (3 new codings)')
    expect(historyKind(plan.command.label)).toBe('codificacion')

    const after = await run(db, b.p, plan.command)
    expect(Object.values(after.users).map((u) => u.name).sort()).toEqual(['Director', 'Doctorando'])
    expect(after.codes[b.carga.id].description).toBeUndefined()
    expect(after.codes[d.nuevo.id].parentId).toBe(b.rel.id)
    expect(after.selections[d.q2].createdBy).toBe(d.dir.id)
    expect(after.notes[d.memo].targetIds).toEqual([d.q2])
    expect(after.selections[d.q2].noteIds).toEqual([d.memo])
    expect(after.selections[b.shared].codingIds).toHaveLength(2)
    expect(codersOf(after).map((c) => [c.name, c.codings])).toEqual([
      ['Director', 3],
      ['Doctorando', 1],
    ])
    // The saved database matches the screen.
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(after))

    // Now it can be measured: they agree on the shared quote; the rest was coded only by the advisor.
    const doct = codersOf(after).find((c) => c.name === 'Doctorando')!.id
    const r = agreement(after, { coderA: doct, coderB: d.dir.id, codeIds: [b.carga.id, b.apoyo.id] })
    expect(r.rows[0].counts.both).toBe('La carga laboral es alta.'.length)
    expect(r.rows[0].percent).toBe(1)
    expect(r.rows[1].counts.onlyB).toBe('Mis colegas me apoyan.'.length)

    // Undo in one step: it goes back exactly to how it was, in memory and in the database.
    const back = await undo(db, after, plan.command)
    expect(snapshot(back)).toEqual(snapshot(b.p))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(b.p))
  })

  it('bringing in the same thing twice duplicates nothing', () => {
    const b = base()
    const d = director(b)
    const first = planMerge(b.p, d.o, { otherName: 'Director' })
    const p1 = mem(b.p, first.command)
    const again = planMerge(p1, d.o, { otherName: 'Director' })
    expect(again.summary.citas.nuevas).toBe(0)
    expect(again.summary.codificaciones.nuevas).toBe(0)
    expect(mergeIsEmpty(again.summary)).toBe(true)
    // Merging the project with itself adds nothing either.
    expect(mergeIsEmpty(planMerge(b.p, b.p, { otherName: 'X' }).summary)).toBe(true)
  })

  it('without GUIDs in common: documents by identical text, codes by path, and the rest is created', async () => {
    const b = base()
    // Another project made separately (other GUIDs) with the same interviews, except one that was edited.
    let o = newProject('Copia del director')
    const e1 = makeTextSource({}, 'Entrevista 1 (copia)', T1)
    const e3 = makeTextSource({}, 'Entrevista 2 editada', `${T2} Fin.`)
    o = mem(o, cmdAddSources([e1, e3]))
    const rel = makeCode('relaciones')
    const apoyo = makeCode('Apoyo ', rel.id)
    const otro = makeCode('Otro')
    for (const c of [rel, apoyo, otro]) o = mem(o, cmdCreateCode(c))
    const start = T1.indexOf('Mis colegas')
    const q = cmdCreateQuotation(o, {}, e1.id, { kind: 'text', start, end: T1.length }, 'Mis colegas me apoyan.', [apoyo.id, otro.id])
    o = mem(o, q)
    const q2 = cmdCreateQuotation(o, {}, e3.id, { kind: 'text', start: 0, end: 9 }, 'Sin colega', [otro.id])
    o = mem(o, q2)

    const plan = planMerge(b.p, o, { otherName: 'Director' })
    expect(plan.summary.documentos).toEqual({ porGuid: 0, porTexto: 1, nuevos: 1 })
    expect(plan.summary.codigos).toEqual({ porGuid: 0, porRuta: 2, nuevos: 1 })
    expect(plan.summary.otrasSinAutor).toBe(3)
    expect(plan.summary.porCodificador).toEqual([{ name: 'Director', n: 3, nuevo: true }])
    const p = mem(b.p, plan.command)
    const moved = p.selections[q.quotationId]
    expect(moved.sourceId).toBe(b.d1.id) // it landed in our interview, in the same place
    expect(p.sources[b.d1.id].text!.slice(moved.anchor.kind === 'text' ? moved.anchor.start : 0, T1.length)).toBe('Mis colegas me apoyan.')
    const codes = moved.codingIds.map((id) => p.codings[id].codeId)
    expect(codes).toContain(b.apoyo.id) // "relaciones › Apoyo " = "Relaciones › Apoyo"
    expect(codes).toContain(otro.id)
    expect(p.sourceOrder).toHaveLength(3)
    expect(p.sources[e3.id].name).toBe('Entrevista 2 editada')
    expect(Object.values(p.users).map((u) => u.name)).toEqual(['Director'])

    // When undoing nothing is left.
    expect(snapshot(applyOps(p, plan.command.undo))).toEqual(snapshot(b.p))
  })

  it('a document with the same GUID but other text is not mixed: it comes in separately', () => {
    const b = base()
    let o: Project = structuredClone(b.p)
    o = { ...o, sources: { ...o.sources, [b.d2.id]: { ...o.sources[b.d2.id], text: 'Texto cambiado por completo.' } } }
    const plan = planMerge(b.p, o, { otherName: 'Director' })
    expect(plan.summary.documentos).toEqual({ porGuid: 1, porTexto: 0, nuevos: 1 })
    expect(plan.summary.conflictos[0]).toMatch(/same identifier .* different content/)
    const p = mem(b.p, plan.command)
    expect(p.sourceOrder).toHaveLength(3)
    expect(p.sources[b.d2.id].text).toBe(T2)
  })

  it('end to end with the real .qdpx: export the advisor\'s copy, read it and merge it', async () => {
    const b = base()
    const d = director(b)
    const none = { has: () => false, read: async () => new Uint8Array() }
    const file = await exportQdpx(d.o, none)
    const { project: other } = await importRefiQda({ fileName: 'director.qdpx', data: file.bytes })
    const plan = planMerge(b.p, other, { otherName: 'Director', ownName: 'Doctorando' })
    expect(plan.summary.documentos.porGuid).toBe(2)
    expect(plan.summary.citas).toEqual({ nuevas: 2, yaEstaban: 1 })
    expect(plan.summary.codificaciones.nuevas).toBe(3)
    expect(plan.summary.porCodificador).toEqual([{ name: 'Director', n: 3, nuevo: true }])
    const p = mem(b.p, plan.command)
    expect(p.users[d.dir.id]?.name).toBe('Director')
  })

  it('the files of new documents are copied and linked again', () => {
    const b = base()
    let o = newProject('Con PDF')
    const pdf = { ...makeTextSource({}, 'Informe', ''), kind: 'pdf' as const, text: undefined }
    pdf.mediaFile = { declaredPath: 'internal://informe.pdf', scheme: 'internal', zipEntry: 'sources/informe.pdf', status: 'ok' }
    o = mem(o, cmdAddSources([pdf]))
    const plan = planMerge(b.p, o, { otherName: 'Director' })
    expect(plan.files).toEqual([{ sourceId: pdf.id, field: 'mediaFile', zipEntry: 'sources/informe.pdf' }])
    // Without copying: it stays as missing (it never points to a file of this project).
    const put = plan.command.do.find((x) => x.op === 'putSource')
    expect(put?.op === 'putSource' && put.s.mediaFile).toMatchObject({ zipEntry: undefined, status: 'faltante' })
    const fixed = relinkFiles(plan.command, new Map([[`${pdf.id}:mediaFile`, 'local/x-informe.pdf']]))
    const put2 = fixed.do.find((x) => x.op === 'putSource')
    expect(put2?.op === 'putSource' && put2.s.mediaFile).toMatchObject({ zipEntry: 'local/x-informe.pdf', status: 'ok' })
  })
})
