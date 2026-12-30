import { describe, expect, it } from 'vitest'
import { exportQdpx, verifyExport } from '../qdpx/export.ts'
import { archiveFromBytes, importRefiQda } from '../qdpx/import.ts'
import { newProject, type Anchor, type Project, type Selection } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateTextQuotation, cmdDeleteQuotation, cmdDeleteSource, cmdUpdateRegion, makeTextSource } from './commands.ts'
import { numbersToSql, withNumbers } from './numbers.ts'
import { applyOps, opsToSql, type Command, type Op } from './ops.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb } from './testkit.ts'

const TEXT = 'My mother picks up the children. I work until late. On Sundays I rest.'

/** As the app does it (session.ts): numbers after each change, in memory and in the database. */
async function start() {
  const db = nodeDb()
  let p = newProject('Numbers')
  await saveProject(db, p, 'n')
  const step = async (ops: Op[], label: string) => {
    const { project, added } = withNumbers(applyOps(p, ops), p)
    await db.batch([...opsToSql(ops, label), ...numbersToSql(added)])
    p = project
  }
  const run = (c: Command | null) => step(c!.do, c!.label)
  const undo = (c: Command | null) => step(c!.undo, 'undo')
  const a = makeTextSource({}, 'Ana', TEXT)
  const b = makeTextSource({}, 'Bea', TEXT)
  await run(cmdAddSources([a, b]))
  const quote = async (doc: string, words: string) => {
    const s = TEXT.indexOf(words)
    const c = cmdCreateTextQuotation(p, {}, doc, s, s + words.length, [])
    await run(c)
    return c.quotationId
  }
  return { db, a, b, run, undo, quote, now: () => p, n: (id: string) => p.numbers?.[id]?.n }
}

describe('fixed numbers', () => {
  it('coding something earlier does not change the number of a quote', async () => {
    const t = await start()
    const sunday = await t.quote(t.b.id, 'On Sundays')
    const mother = await t.quote(t.b.id, 'My mother')
    expect([t.n(t.b.id), t.n(sunday), t.n(mother)]).toEqual([2, 1, 2])
  })

  it('a deleted number is not reused, not even after reopening, and undoing gives the same one back', async () => {
    const t = await start()
    await t.quote(t.a.id, 'My mother')
    const late = await t.quote(t.a.id, 'until late')
    const del = cmdDeleteQuotation(t.now(), late)
    await t.run(del)
    const p2 = (await loadProject(t.db)).project
    expect(p2.numbers).toEqual(t.now().numbers)
    const rest = await t.quote(t.a.id, 'I rest')
    expect(t.n(rest)).toBe(3)
    await t.undo(del)
    expect(t.n(late)).toBe(2)
  })

  it('deleting a document does not change the number of the others', async () => {
    const t = await start()
    const q = await t.quote(t.b.id, 'I work')
    const del = cmdDeleteSource(t.now(), t.a.id)
    await t.run(del)
    const c = makeTextSource({}, 'Carla', TEXT)
    await t.run(cmdAddSources([c]))
    expect([t.n(t.b.id), t.n(q), t.n(c.id)]).toEqual([2, 1, 3])
    await t.undo(del)
    expect(t.n(t.a.id)).toBe(1)
  })

  it('a project from before gets the numbers it was showing: reading order, same anchor same number', async () => {
    const t = await start()
    const sunday = await t.quote(t.a.id, 'On Sundays')
    const mother = await t.quote(t.a.id, 'My mother')
    await t.db.batch([{ sql: 'DROP TABLE numbering' }])
    const first = (await loadProject(t.db)).project
    expect([first.numbers![mother].n, first.numbers![sunday].n]).toEqual([1, 2])
    expect((await loadProject(t.db)).project.numbers).toEqual(first.numbers)

    const sel = (id: string, anchor: Anchor): Selection => ({ id, sourceId: t.a.id, name: id, anchor, codingIds: [], noteIds: [] })
    const sels = [sel('x', { kind: 'text', start: 3, end: 8 }), sel('y', { kind: 'text', start: 3, end: 8 }), sel('w', { kind: 'whole' })]
    const p = applyOps(newProject('p'), [{ op: 'putSource', s: t.a }, ...sels.map((q): Op => ({ op: 'putQuotation', q }))])
    const n = withNumbers(p).project.numbers!
    expect([n.w.n, n.x.n, n.y.n]).toEqual([1, 2, 2])
  })

  it('if two quotes on the same region separate, the one that stays keeps the number', () => {
    const at = (x1: number): Anchor => ({ kind: 'picture', x1, y1: 0, x2: x1 + 10, y2: 10 })
    const src = { ...makeTextSource({}, 'Photo', ''), kind: 'picture' as const }
    const q = (id: string): Selection => ({ id, sourceId: src.id, name: id, anchor: at(0), codingIds: [], noteIds: [] })
    const p = withNumbers(applyOps(newProject('p'), [{ op: 'putSource', s: src }, { op: 'putQuotation', q: q('x') }, { op: 'putQuotation', q: q('y') }])).project
    const move = cmdUpdateRegion(p, 'x', at(50) as Extract<Anchor, { kind: 'picture' }>)!
    const moved = withNumbers(applyOps(p, move.do), p).project
    expect([moved.numbers!.x.n, moved.numbers!.y.n]).toEqual([2, 1])
  })

  it('they travel in the exported file, with gaps and all, and a damaged list is ignored', async () => {
    const t = await start()
    const sunday = await t.quote(t.b.id, 'On Sundays')
    const late = await t.quote(t.b.id, 'until late')
    const mother = await t.quote(t.b.id, 'My mother')
    await t.run(cmdDeleteQuotation(t.now(), late))
    const { bytes, xml } = await exportQdpx(t.now(), await archiveFromBytes(undefined))
    expect((await verifyExport(t.now(), bytes)).ok).toBe(true)
    const back: Project = withNumbers((await importRefiQda({ fileName: 'x.qdpx', data: bytes })).project).project
    expect([back.numbers![t.b.id].n, back.numbers![sunday].n, back.numbers![late].n, back.numbers![mother].n]).toEqual([2, 1, 2, 3])
    const damaged = new TextEncoder().encode(xml.replace('qualithread-numbers [', 'qualithread-numbers {'))
    expect((await importRefiQda({ fileName: 'x.qde', data: damaged })).project.numbers).toBeUndefined()
  })
})
