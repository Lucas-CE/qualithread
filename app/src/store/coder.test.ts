import { describe, expect, it } from 'vitest'
import { agreement, codersOf } from '../analysis/agreement.ts'
import { authorsOf, describeFilter, filterQuotes } from '../analysis/query.ts'
import { historyKind } from '../analysis/history.ts'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject } from '../qdpx/model.ts'
import { readHistory } from './history.ts'
import {
  cmdAddCoding,
  cmdAddSources,
  cmdAddUser,
  cmdCreateCode,
  cmdCreateMemo,
  cmdCreateTextQuotation,
  cmdRemoveUser,
  cmdRenameUser,
  makeCode,
  makeTextSource,
  newId,
  userByName,
  userWork,
} from './commands.ts'
import { planMerge } from './merge.ts'
import { applyOps } from './ops.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const TEXT = 'La carga laboral es alta. Mis colegas me apoyan.'
const NO_FILES = { has: () => false, read: async () => new Uint8Array() }

async function setup() {
  const db = nodeDb()
  let p = newProject('Quién codifica')
  await saveProject(db, p, 'q')
  const doc = makeTextSource({}, 'Entrevista 1', TEXT)
  p = await run(db, p, cmdAddSources([doc]))
  const carga = makeCode('Carga')
  const apoyo = makeCode('Apoyo')
  p = await run(db, p, cmdCreateCode(carga))
  p = await run(db, p, cmdCreateCode(apoyo))
  return { db, p, doc, carga, apoyo }
}

describe('who is coding', () => {
  it('adding a person is saved, stays in the history and can be undone', async () => {
    const { db, p } = await setup()
    const add = cmdAddUser(p, '  Ana   Pérez ')!
    expect(add.label).toBe('Add coder Ana Pérez')
    expect(historyKind(add.label)).toBe('proyecto')
    const p1 = await run(db, p, add)
    expect(p1.users[add.userId]).toEqual({ id: add.userId, name: 'Ana Pérez' })
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
    // With the same name (ignoring case and spaces) no other one is created: the existing one is chosen.
    expect(cmdAddUser(p1, 'ana  pérez')).toBeNull()
    expect(userByName(p1, 'ANA PÉREZ')?.id).toBe(add.userId)
    expect(cmdAddUser(p1, '   ')).toBeNull()
    const p2 = await undo(db, p1, add)
    expect(p2.users).toEqual({})
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p2))
    expect((await readHistory(db)).map((e) => e.label).slice(-2)).toEqual(['Add coder Ana Pérez', 'Undo: Add coder Ana Pérez'])
  })

  it('what is coded with a current user keeps its author on the round trip through the .qdpx', async () => {
    const { db, doc, carga, apoyo, ...s } = await setup()
    const add = cmdAddUser(s.p, 'Ana')!
    let p = await run(db, s.p, add)
    const ctx = { userId: add.userId }
    const quote = cmdCreateTextQuotation(p, ctx, doc.id, 0, 25, [carga.id])
    p = await run(db, p, quote)
    p = await run(db, p, cmdAddCoding(p, ctx, quote.quotationId, apoyo.id))
    const memo = cmdCreateMemo(ctx, 'Primera impresión', quote.quotationId)
    p = await run(db, p, memo)
    // A quote without an author (from before choosing who is coding) stays without an author.
    const anon = cmdCreateTextQuotation(p, {}, doc.id, 26, TEXT.length, [apoyo.id])
    p = await run(db, p, anon)

    const out = await exportQdpx(p, NO_FILES)
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(back.users).toEqual({ [add.userId]: { id: add.userId, name: 'Ana' } })
    const q = back.selections[quote.quotationId]
    expect(q.createdBy).toBe(add.userId)
    expect(q.codingIds.map((id) => back.codings[id].createdBy)).toEqual([add.userId, add.userId])
    expect(back.notes[memo.noteId].createdBy).toBe(add.userId)
    const a = back.selections[anon.quotationId]
    expect(a.createdBy).toBeUndefined()
    expect(a.codingIds.map((id) => back.codings[id].createdBy)).toEqual([undefined])
  })

  it('search quotes by author', async () => {
    const { db, doc, carga, apoyo, ...s } = await setup()
    const ana = cmdAddUser(s.p, 'Ana')!
    let p = await run(db, s.p, ana)
    const beto = cmdAddUser(p, 'Beto')!
    p = await run(db, p, beto)
    const q1 = cmdCreateTextQuotation(p, { userId: ana.userId }, doc.id, 0, 25, [carga.id])
    p = await run(db, p, q1)
    // Beto codes Ana's quote with another code: the quote belongs to both.
    p = await run(db, p, cmdAddCoding(p, { userId: beto.userId }, q1.quotationId, apoyo.id))
    const q2 = cmdCreateTextQuotation(p, {}, doc.id, 26, TEXT.length, [apoyo.id])
    p = await run(db, p, q2)

    expect(authorsOf(p, p.selections[q1.quotationId])).toEqual([ana.userId, beto.userId])
    expect(authorsOf(p, p.selections[q2.quotationId])).toEqual([''])
    const ids = (authorId?: string) => filterQuotes(p, { authorId }).map((q) => q.id)
    expect(ids()).toEqual([q1.quotationId, q2.quotationId])
    expect(ids(ana.userId)).toEqual([q1.quotationId])
    expect(ids(beto.userId)).toEqual([q1.quotationId])
    expect(ids('')).toEqual([q2.quotationId])
    expect(describeFilter(p, { authorId: beto.userId })).toBe('Quotes by Beto')
    expect(describeFilter(p, { authorId: '' })).toBe('Quotes without an author')
  })

  it('when bringing in the work of another coder, your own work without an author can go to whoever codes here', async () => {
    const { db, doc, carga, ...s } = await setup()
    // Before choosing who is coding: a quote without an author. Then Ana codes another one.
    let p = await run(db, s.p, cmdCreateTextQuotation(s.p, {}, doc.id, 0, 25, [carga.id]))
    const ana = cmdAddUser(p, 'Ana')!
    p = await run(db, p, ana)
    p = await run(db, p, cmdCreateTextQuotation(p, { userId: ana.userId }, doc.id, 26, TEXT.length, [carga.id]))
    // The other coder starts from the same copy and codes in their own name.
    let other = structuredClone(p)
    const dir = cmdAddUser(other, 'Director')!
    other = applyOps(other, dir.do)
    other = applyOps(other, cmdCreateTextQuotation(other, { userId: dir.userId }, doc.id, 0, 25, [carga.id]).do)

    // The interface suggests the name of whoever codes here: no second "Ana" is created, the same one is used.
    const plan = planMerge(p, other, { otherName: '', ownName: 'Ana' }, 'director.qdpx')
    expect(plan.summary.propiasSinAutor).toBe(1)
    expect(plan.summary.porCodificador).toEqual([{ name: 'Director', n: 1, nuevo: true }])
    const merged = await run(db, p, plan.command)
    expect(Object.values(merged.users).map((u) => u.name).sort()).toEqual(['Ana', 'Director'])
    const byAna = Object.values(merged.codings).filter((c) => c.createdBy === ana.userId)
    expect(byAna).toHaveLength(2)
  })
})

/** Ana and Beto code the same interview (Ana added it); Beto also put "Carga" on Ana's quote. */
async function twoCoders() {
  const db = nodeDb()
  let p = newProject('Dos codificadores')
  await saveProject(db, p, 'q')
  const ana = cmdAddUser(p, 'Ana')!
  p = await run(db, p, ana)
  const beto = cmdAddUser(p, 'Beto')!
  p = await run(db, p, beto)
  const A = { userId: ana.userId }
  const B = { userId: beto.userId }
  const doc = makeTextSource(A, 'Entrevista 1', TEXT)
  p = await run(db, p, cmdAddSources([doc]))
  const carga = makeCode('Carga')
  const apoyo = makeCode('Apoyo')
  p = await run(db, p, cmdCreateCode(carga))
  p = await run(db, p, cmdCreateCode(apoyo))
  // Ana: "La carga laboral es alta." with Carga (the coding has no author: it belongs to whoever created the quote).
  const qa = cmdCreateTextQuotation(p, A, doc.id, 0, 25, [carga.id])
  p = await run(db, p, qa)
  const anaCoding = p.selections[qa.quotationId].codingIds[0]
  p = await run(db, p, { label: 'Codificar', do: [{ op: 'putCoding', c: { ...p.codings[anaCoding], createdBy: undefined } }], undo: [] })
  // Beto (as it arrives when bringing in his work): the same quote with Carga in his name, and Apoyo.
  const betoCarga = { id: newId(), codeId: carga.id, selectionId: qa.quotationId, createdBy: beto.userId }
  p = await run(db, p, { label: 'Traer el trabajo de Beto', do: [{ op: 'putCoding', c: betoCarga }], undo: [] })
  p = await run(db, p, cmdAddCoding(p, B, qa.quotationId, apoyo.id))
  // Beto: "Mis colegas me apoyan." with Apoyo; and a memo by Ana about her quote.
  const qb = cmdCreateTextQuotation(p, B, doc.id, 26, TEXT.length, [apoyo.id])
  p = await run(db, p, qb)
  const memo = cmdCreateMemo(A, 'Idea de Ana', qa.quotationId)
  p = await run(db, p, memo)
  return { db, p, ana: ana.userId, beto: beto.userId, doc, carga, apoyo, qa: qa.quotationId, qb: qb.quotationId, memo: memo.noteId, anaCoding, betoCarga: betoCarga.id }
}

describe('rename and remove a coder', () => {
  it('renaming: it is saved, stays in the history, can be undone and their work stays in their name', async () => {
    const { db, p, ana, beto, qa } = await twoCoders()
    expect(cmdRenameUser(p, ana, '  Ana ')).toBeNull() // the same name
    expect(cmdRenameUser(p, ana, ' ')).toBeNull()
    expect(cmdRenameUser(p, ana, 'beto')).toBeNull() // already belongs to someone else
    expect(cmdRenameUser(p, 'no-existe', 'Carla')).toBeNull()
    expect(cmdRenameUser(p, ana, 'ANA')).not.toBeNull() // changing only the case is allowed

    const ren = cmdRenameUser(p, ana, ' Ana   María ')!
    expect(ren.label).toBe('Rename coder Ana to Ana María')
    expect(historyKind(ren.label)).toBe('proyecto')
    const p1 = await run(db, p, ren)
    expect(p1.users[ana]).toEqual({ id: ana, name: 'Ana María' })
    expect(p1.selections[qa].createdBy).toBe(ana)
    expect(authorsOf(p1, p1.selections[qa])).toEqual([ana, beto])
    expect(describeFilter(p1, { authorId: ana })).toBe('Quotes by Ana María')
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))

    const p2 = await undo(db, p1, ren)
    expect(snapshot(p2)).toEqual(snapshot(p))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p))
    expect((await readHistory(db)).map((e) => e.label).slice(-2)).toEqual(['Rename coder Ana to Ana María', 'Undo: Rename coder Ana to Ana María'])
  })

  it('the new name goes out in the .qdpx and comes back the same', async () => {
    const { db, p, ana, beto, qa, qb, memo, doc } = await twoCoders()
    const p1 = await run(db, p, cmdRenameUser(p, ana, 'Ana María'))
    const out = await exportQdpx(p1, NO_FILES)
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(back.users).toEqual({ [ana]: { id: ana, name: 'Ana María' }, [beto]: { id: beto, name: 'Beto' } })
    expect(back.selections[qa].createdBy).toBe(ana)
    expect(back.selections[qb].createdBy).toBe(beto)
    expect(back.notes[memo].createdBy).toBe(ana)
    expect(back.sources[doc.id].createdBy).toBe(ana)
    expect(codersOf(back).map((c) => [c.name, c.codings])).toEqual(codersOf(p1).map((c) => [c.name, c.codings]))
  })

  it('removing someone who did nothing: they are removed and it can be undone', async () => {
    const { db, p } = await twoCoders()
    const carla = cmdAddUser(p, 'Carla')!
    const p0 = await run(db, p, carla)
    expect(userWork(p0, carla.userId).total).toBe(0)
    const rm = cmdRemoveUser(p0, carla.userId)!
    expect(rm.label).toBe('Delete coder Carla')
    expect(rm.do).toEqual([{ op: 'delUser', id: carla.userId }])
    expect(historyKind(rm.label)).toBe('proyecto')
    const p1 = await run(db, p0, rm)
    expect(p1.users[carla.userId]).toBeUndefined()
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, rm)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p0))
  })

  it('handing their work to someone else: every author changes, repeated codings are merged and one undo puts it back exactly', async () => {
    const { db, p, ana, beto, qa, memo, doc, carga, anaCoding, betoCarga } = await twoCoders()
    expect(userWork(p, ana)).toEqual({ citas: 1, codificaciones: 1, memos: 1, documentos: 1, total: 4, enCitasAjenas: 0 })
    expect(cmdRemoveUser(p, ana, ana)).toBeNull()
    expect(cmdRemoveUser(p, ana, 'no-existe')).toBeNull()

    const rm = cmdRemoveUser(p, ana, beto)!
    expect(rm.label).toBe('Delete coder Ana (their work goes to Beto)')
    expect(historyKind(rm.label)).toBe('proyecto')
    expect(rm.merged).toBe(1)
    const p1 = await run(db, p, rm)
    expect(Object.keys(p1.users)).toEqual([beto])
    expect(p1.sources[doc.id].createdBy).toBe(beto)
    expect(p1.selections[qa].createdBy).toBe(beto)
    expect(p1.notes[memo].createdBy).toBe(beto)
    // Ana's "Carga" and Beto's on the same quote become a single one (Beto's).
    expect(p1.codings[anaCoding]).toBeUndefined()
    expect(p1.selections[qa].codingIds.map((id) => p1.codings[id].codeId).filter((c) => c === carga.id)).toHaveLength(1)
    expect(p1.codings[betoCarga].createdBy).toBe(beto)
    // Nothing is left in Ana's name.
    const all = [...Object.values(p1.sources), ...Object.values(p1.selections), ...Object.values(p1.codings), ...Object.values(p1.notes)]
    expect(all.some((x) => x.createdBy === ana)).toBe(false)
    expect(codersOf(p1).map((c) => [c.name, c.codings])).toEqual([['Beto', 3]])
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))

    const p2 = await undo(db, p1, rm)
    expect(snapshot(p2)).toEqual(snapshot(p))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p))
    // and redoing leaves it the same again
    const p3 = await run(db, p2, rm)
    expect(snapshot(p3)).toEqual(snapshot(p1))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
  })

  it('leaving their work without an author: it goes out without an author in the .qdpx and can be undone', async () => {
    const { db, p, ana, beto, qa, memo, doc } = await twoCoders()
    const rm = cmdRemoveUser(p, ana, null)!
    expect(rm.label).toBe('Delete coder Ana (their work is left without an author)')
    expect(rm.merged).toBe(0)
    const p1 = await run(db, p, rm)
    expect(p1.selections[qa].createdBy).toBeUndefined()
    expect(p1.notes[memo].createdBy).toBeUndefined()
    expect(p1.sources[doc.id].createdBy).toBeUndefined()
    expect(authorsOf(p1, p1.selections[qa])).toEqual(['', beto])
    expect(codersOf(p1).map((c) => [c.name, c.codings])).toEqual([
      ['Beto', 3],
      ['No author', 1],
    ])
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))

    const out = await exportQdpx(p1, NO_FILES)
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(Object.values(back.users).map((u) => u.name)).toEqual(['Beto'])
    expect(back.selections[qa].createdBy).toBeUndefined()

    const p2 = await undo(db, p1, rm)
    expect(snapshot(p2)).toEqual(snapshot(p))
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p))
  })

  it('someone who coded another person\'s quotes cannot be left without an author (their work would pass to that person)', async () => {
    const { p, ana, beto } = await twoCoders()
    // Beto put Carga and Apoyo on Ana's quote: without an author, they would become Ana's.
    expect(userWork(p, beto)).toMatchObject({ citas: 1, codificaciones: 3, enCitasAjenas: 2 })
    expect(cmdRemoveUser(p, beto, null)).toBeNull()
    expect(cmdRemoveUser(p, beto, ana)).not.toBeNull()
    expect(userWork(p, ana).enCitasAjenas).toBe(0)
  })

  it('intercoder agreement does not change when renaming, and comes back the same when undoing a removal', async () => {
    const { db, p, ana, beto, carga, apoyo } = await twoCoders()
    const opts = { coderA: ana, coderB: beto, codeIds: [carga.id, apoyo.id] }
    const before = agreement(p, opts)
    expect(before.total.counts.both).toBe(25) // both put Carga on "La carga laboral es alta."

    const p1 = await run(db, p, cmdRenameUser(p, ana, 'Ana María'))
    expect(agreement(p1, opts)).toEqual(before)
    expect(codersOf(p1).find((c) => c.id === ana)?.name).toBe('Ana María')

    const rm = cmdRemoveUser(p1, ana, beto)!
    const p2 = await run(db, p1, rm)
    // Ana no longer coded anything: there is nobody to compare her with.
    expect(agreement(p2, opts).total.quotesA).toBe(0)
    const p3 = await undo(db, p2, rm)
    expect(agreement(p3, opts)).toEqual(before)
    expect(agreement((await loadProject(db)).project, opts)).toEqual(before)
  })

  it('bringing in work from a copy with the old name does not duplicate the person; after removing them their work is not duplicated', async () => {
    const { db, p, ana, beto, doc, apoyo } = await twoCoders()
    // Beto's copy, from before the change, with a new quote of his.
    let other = structuredClone(p)
    other = applyOps(other, cmdCreateTextQuotation(other, { userId: beto }, doc.id, 3, 8, [apoyo.id]).do)

    const p1 = await run(db, p, cmdRenameUser(p, ana, 'Ana María'))
    const plan = planMerge(p1, other, { otherName: '' }, 'beto.qdpx')
    expect(plan.summary.porCodificador).toEqual([{ name: 'Beto', n: 1, nuevo: false }])
    const merged = applyOps(p1, plan.command.do)
    expect(Object.values(merged.users).map((u) => u.name).sort()).toEqual(['Ana María', 'Beto'])

    // Remove Ana handing her work to Beto and bring the copy in again: her quotes, memos and codings are already there
    // (by GUID) and are not repeated. Only the "Carga" that was merged with Beto's comes back, because the copy says
    // Ana made it: the file brings Ana and she returns with that (like any coder brought in).
    const p2 = await run(db, p1, cmdRemoveUser(p1, ana, beto))
    const again = planMerge(p2, other, { otherName: '' }, 'beto.qdpx')
    expect(again.summary.citas).toEqual({ nuevas: 1, yaEstaban: 2 })
    expect(again.summary.memos.nuevos).toBe(0)
    expect(again.summary.porCodificador).toEqual([
      { name: 'Ana', n: 1, nuevo: true },
      { name: 'Beto', n: 1, nuevo: false },
    ])
    const m2 = applyOps(p2, again.command.do)
    expect(Object.keys(m2.codings).length).toBe(Object.keys(p2.codings).length + 2)
  })
})
