import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { cmdCreateTextQuotation, cmdDeleteQuotation, cmdDeleteSource, combine } from './commands.ts'
import { cmdDeleteQuoteLink, cmdLinkQuotes, cmdUpdateQuoteLink, quoteLinks, quoteRelations } from './links.ts'
import { loadProject, saveProject } from './persist.ts'
import { FIXTURES, imported, nodeDb, run, snapshot, undo } from './testkit.ts'

async function setup() {
  const p0 = await imported(join(FIXTURES, 'ejemplo-spec.qdpx'))
  const db = nodeDb()
  await saveProject(db, p0, 'p')
  // A third quote of our own, to have something to link to.
  const docId = p0.sourceOrder[0]
  const text = p0.sources[docId].text!
  const at = text.length - 20
  const make = cmdCreateTextQuotation(p0, {}, docId, at, at + 10, [])
  const p = await run(db, p0, make)
  const [a, b] = p.sources[docId].selectionIds.filter((id) => p.selections[id].anchor.kind === 'text')
  return { p, db, a, b, c: make.quotationId, docId }
}

const reload = async (db: ReturnType<typeof nodeDb>) => (await loadProject(db)).project

describe('links between quotes', () => {
  it('linking is saved, shows from both quotes and undoing removes it', async () => {
    const { p, db, a, c } = await setup()
    const cmd = cmdLinkQuotes(p, a, c, 'contradice')!
    const p1 = await run(db, p, cmd)
    expect(quoteLinks(p1, a)).toMatchObject([{ outgoing: true, other: { id: c }, link: { name: 'contradice' } }])
    expect(quoteLinks(p1, c)).toMatchObject([{ outgoing: false, other: { id: a } }])
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    expect(quoteRelations(p1)[0]).toBe('contradice')

    const p2 = await undo(db, p1, cmd)
    expect(quoteLinks(p2, a)).toEqual([])
    expect(snapshot(await reload(db))).toEqual(snapshot(p))
  })

  it('does not link a quote to itself or repeat the same link', async () => {
    const { p, db, a, c } = await setup()
    expect(cmdLinkQuotes(p, a, a, 'apoya')).toBeNull()
    const p1 = await run(db, p, cmdLinkQuotes(p, a, c, 'apoya'))
    expect(cmdLinkQuotes(p1, a, c, 'apoya')).toBeNull()
    // Another relation between the same two is fine.
    expect(cmdLinkQuotes(p1, a, c, 'explica')).not.toBeNull()
  })

  it('change the relation and reverse the direction', async () => {
    const { p, db, a, c } = await setup()
    const link = cmdLinkQuotes(p, a, c, 'apoya')!
    const p1 = await run(db, p, link)
    const p2 = await run(db, p1, cmdUpdateQuoteLink(p1, link.linkId, { name: 'explica' }))
    expect(p2.links[link.linkId]).toMatchObject({ name: 'explica', originId: a, targetId: c })
    const rev = cmdUpdateQuoteLink(p2, link.linkId, { reverse: true })!
    const p3 = await run(db, p2, rev)
    expect(p3.links[link.linkId]).toMatchObject({ originId: c, targetId: a })
    expect(snapshot(await reload(db))).toEqual(snapshot(p3))
    expect((await undo(db, p3, rev)).links[link.linkId]).toMatchObject({ originId: a, targetId: c })
    expect(cmdUpdateQuoteLink(p3, link.linkId, { name: 'explica' })).toBeNull()
  })

  it('remove the link and undo', async () => {
    const { p, db, a, c } = await setup()
    const link = cmdLinkQuotes(p, a, c, 'apoya')!
    const p1 = await run(db, p, link)
    const del = cmdDeleteQuoteLink(p1, link.linkId)!
    const p2 = await run(db, p1, del)
    expect(p2.links[link.linkId]).toBeUndefined()
    const p3 = await undo(db, p2, del)
    expect(snapshot(p3)).toEqual(snapshot(p1))
  })

  it('deleting a quote removes its links (and undoing brings them back)', async () => {
    const { p, db, a, b, c } = await setup()
    let q = await run(db, p, cmdLinkQuotes(p, a, c, 'apoya'))
    q = await run(db, q, cmdLinkQuotes(q, b, c, 'contradice'))
    const del = cmdDeleteQuotation(q, c)!
    const q1 = await run(db, q, del)
    expect(Object.values(q1.links).filter((l) => l.originId === c || l.targetId === c)).toEqual([])
    expect(snapshot(await reload(db))).toEqual(snapshot(q1))
    const q2 = await undo(db, q1, del)
    expect(snapshot(q2)).toEqual(snapshot(q))
    expect(snapshot(await reload(db))).toEqual(snapshot(q))
  })

  it('deleting two quotes linked to each other at once can be undone', async () => {
    const { p, db, a, c } = await setup()
    const q = await run(db, p, cmdLinkQuotes(p, a, c, 'apoya'))
    const del = combine('Eliminar citas', [cmdDeleteQuotation(q, a), cmdDeleteQuotation(q, c)])!
    const q1 = await run(db, q, del)
    expect(Object.keys(q1.links).filter((id) => q.links[id] && !p.links[id])).toEqual([])
    expect(snapshot(await undo(db, q1, del))).toEqual(snapshot(q))
  })

  it('deleting the document removes the links of its quotes', async () => {
    const { p, db, a, c, docId } = await setup()
    const q = await run(db, p, cmdLinkQuotes(p, a, c, 'apoya'))
    const del = cmdDeleteSource(q, docId)!
    const q1 = await run(db, q, del)
    expect(Object.values(q1.links).some((l) => !q1.selections[l.originId] && !q1.codes[l.originId])).toBe(false)
    expect(snapshot(await undo(db, q1, del))).toEqual(snapshot(q))
  })

  it('the link travels in the .qdpx', async () => {
    const { p, db, a, c } = await setup()
    const q = await run(db, p, cmdLinkQuotes(p, a, c, 'contradice'))
    const out = await exportQdpx(q, { has: () => false, read: async () => new Uint8Array() })
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    const l = Object.values(back.links).find((x) => x.name === 'contradice')
    expect(l).toMatchObject({ originId: a, targetId: c })
  })
})
