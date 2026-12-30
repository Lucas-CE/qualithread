import { describe, expect, it } from 'vitest'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject, type Project } from '../qdpx/model.ts'
import type { Db } from './db.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateMemo, cmdCreateTextQuotation, cmdDeleteCode, cmdDeleteMemo, cmdDeleteSource, cmdMergeCodes, makeCode, makeTextSource } from './commands.ts'
import {
  autoLayout,
  cmdAddToGraph,
  cmdAutoLayout,
  cmdConnect,
  cmdCreateGraph,
  cmdDeleteEdge,
  cmdDeleteGraph,
  cmdMoveVertices,
  cmdRemoveVertex,
  cmdRenameGraph,
  cmdUpdateEdge,
  edgeInfo,
  neighbors,
  RELATIONS,
  vertexLabel,
} from './network.ts'
import { loadProject, saveProject } from './persist.ts'
import { hasXsdValidator, nodeDb, run, snapshot, undo, validateXsd } from './testkit.ts'

const reload = async (db: Db) => (await loadProject(db)).project
const noFiles = { has: () => false, read: async () => new Uint8Array() }

/** Project with an interview, four codes, a quote and a memo. */
async function sample() {
  const db = nodeDb()
  let p: Project = newProject('Redes')
  await saveProject(db, p, 'nuevo')
  const doc = makeTextSource({}, 'Entrevista A', 'La carga laboral es alta. El liderazgo ayuda.')
  p = await run(db, p, cmdAddSources([doc]))
  const [carga, estres, lider, apoyo] = ['Carga', 'Estrés', 'Liderazgo', 'Apoyo'].map((n) => makeCode(n))
  for (const c of [carga, estres, lider, apoyo]) p = await run(db, p, cmdCreateCode(c))
  const q = cmdCreateTextQuotation(p, {}, doc.id, 0, 25, [carga.id])
  p = await run(db, p, q)
  const memo = cmdCreateMemo({}, 'Idea', carga.id)
  p = await run(db, p, memo)
  return { db, p, doc, carga, estres, lider, apoyo, quoteId: q.quotationId, memoId: memo.noteId }
}

const vOf = (p: Project, gid: string, rid: string) => p.graphs[gid].vertices.find((v) => v.representedId === rid)!

describe('networks', () => {
  it('create, add, connect two codes (creates the relation), move, save and undo', async () => {
    const s = await sample()
    let p = s.p
    const create = cmdCreateGraph(p, '  Mapa central ', [s.carga.id, s.estres.id])
    p = await run(s.db, p, create)
    const gid = create.graphId
    expect(p.graphs[gid].name).toBe('Mapa central')
    expect(p.graphs[gid].vertices.map((v) => vertexLabel(p, v))).toEqual(['Carga', 'Estrés'])
    // those already there are not duplicated
    expect(cmdAddToGraph(p, gid, [s.carga.id])).toBeNull()
    p = await run(s.db, p, cmdAddToGraph(p, gid, [s.memoId, s.doc.id, s.quoteId]))
    expect(p.graphs[gid].vertices).toHaveLength(5)

    const c = vOf(p, gid, s.carga.id)
    const e = vOf(p, gid, s.estres.id)
    const connect = cmdConnect(p, gid, c.id, e.id, 'es causa de')!
    expect(connect.label).toBe('Relate Carga es causa de Estrés')
    p = await run(s.db, p, connect)
    const links = Object.values(p.links)
    expect(links).toHaveLength(1)
    expect(links[0]).toMatchObject({ name: 'es causa de', direction: 'OneWay', originId: s.carga.id, targetId: s.estres.id })
    expect(p.graphs[gid].edges[0].representedId).toBe(links[0].id)

    // memo → code: an arrow of the drawing only, without a relation
    p = await run(s.db, p, cmdConnect(p, gid, vOf(p, gid, s.memoId).id, c.id, 'explica')!)
    expect(Object.keys(p.links)).toHaveLength(1)
    expect(edgeInfo(p, p.graphs[gid].edges[1]).name).toBe('explica')
    expect(cmdConnect(p, gid, c.id, c.id, 'x')).toBeNull()

    const move = cmdMoveVertices(p, gid, [{ id: c.id, x: 400.4, y: -20 }])!
    p = await run(s.db, p, move)
    expect(vOf(p, gid, s.carga.id)).toMatchObject({ x1: 400, y1: -20, x2: 580, y2: 28 })
    expect(cmdMoveVertices(p, gid, [{ id: c.id, x: 400, y: -20 }])).toBeNull()

    expect(snapshot(await reload(s.db))).toEqual(snapshot(p))
    const back = await undo(s.db, p, move)
    expect(vOf(back, gid, s.carga.id).x1).toBe(c.x1)
    const noConn = await undo(s.db, await undo(s.db, p, cmdConnect(p, gid, c.id, e.id, 'x')!), connect)
    expect(noConn.links).toEqual({})
  })

  it('a relation saved in Spanish is kept as stored; the ones offered are in the interface language', async () => {
    const s = await sample()
    const g = cmdCreateGraph(s.p, 'Mapa', [s.carga.id, s.estres.id])
    let p = await run(s.db, s.p, g)
    const [a, b] = [vOf(p, g.graphId, s.carga.id), vOf(p, g.graphId, s.estres.id)]
    p = await run(s.db, p, cmdConnect(p, g.graphId, a.id, b.id, 'está asociado con'))
    p = await reload(s.db)
    expect(edgeInfo(p, p.graphs[g.graphId].edges[0]).name).toBe('está asociado con')
    expect(RELATIONS).toContain('is associated with')
  })

  it('a new node does not land on top of another', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Encima', [s.carga.id])
    p = await run(s.db, p, g)
    const first = p.graphs[g.graphId].vertices[0]
    p = await run(s.db, p, cmdAddToGraph(p, g.graphId, [s.estres.id, s.lider.id], { x: first.x1, y: first.y1 }))
    const vs = p.graphs[g.graphId].vertices
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) expect(Math.abs(vs[i].x1 - vs[j].x1) < 260 && Math.abs(vs[i].y1 - vs[j].y1) < 48).toBe(false)
  })

  it('an existing relation is drawn by itself when both codes are added to another network', async () => {
    const s = await sample()
    let p = s.p
    const g1 = cmdCreateGraph(p, 'Uno', [s.carga.id, s.estres.id])
    p = await run(s.db, p, g1)
    p = await run(s.db, p, cmdConnect(p, g1.graphId, vOf(p, g1.graphId, s.carga.id).id, vOf(p, g1.graphId, s.estres.id).id, 'es causa de'))
    const g2 = cmdCreateGraph(p, 'Dos', [s.estres.id])
    p = await run(s.db, p, g2)
    expect(p.graphs[g2.graphId].edges).toHaveLength(0)
    p = await run(s.db, p, cmdAddToGraph(p, g2.graphId, [s.carga.id]))
    const edge = p.graphs[g2.graphId].edges[0]
    expect(edgeInfo(p, edge).name).toBe('es causa de')
    expect(vertexLabel(p, p.graphs[g2.graphId].vertices.find((v) => v.id === edge.fromVertexId)!)).toBe('Carga')
    expect(neighbors(p, s.carga.id)).toEqual([s.estres.id])
  })

  it('renaming, reversing and deleting a relation updates all the networks', async () => {
    const s = await sample()
    let p = s.p
    const g1 = cmdCreateGraph(p, 'Uno', [s.carga.id, s.estres.id])
    p = await run(s.db, p, g1)
    p = await run(s.db, p, cmdConnect(p, g1.graphId, vOf(p, g1.graphId, s.carga.id).id, vOf(p, g1.graphId, s.estres.id).id, 'es causa de'))
    const g2 = cmdCreateGraph(p, 'Dos', [s.carga.id, s.estres.id])
    p = await run(s.db, p, g2)
    const e1 = p.graphs[g1.graphId].edges[0]

    p = await run(s.db, p, cmdUpdateEdge(p, g1.graphId, e1.id, { name: 'agrava', direction: 'Bidirectional' }))
    expect(edgeInfo(p, p.graphs[g2.graphId].edges[0])).toMatchObject({ name: 'agrava', direction: 'Bidirectional' })
    expect(cmdUpdateEdge(p, g1.graphId, e1.id, { name: 'agrava' })).toBeNull()

    p = await run(s.db, p, cmdUpdateEdge(p, g1.graphId, e1.id, { reverse: true }))
    const link = Object.values(p.links)[0]
    expect([link.originId, link.targetId]).toEqual([s.estres.id, s.carga.id])
    for (const gid of [g1.graphId, g2.graphId]) {
      const e = p.graphs[gid].edges[0]
      expect(p.graphs[gid].vertices.find((v) => v.id === e.fromVertexId)!.representedId).toBe(s.estres.id)
    }

    const del = cmdDeleteEdge(p, g1.graphId, e1.id)!
    expect(del.label).toBe('Delete the relation Estrés agrava Carga')
    const after = await run(s.db, p, del)
    expect(after.links).toEqual({})
    expect(after.graphs[g2.graphId].edges).toEqual([])
    expect(snapshot(await reload(s.db))).toEqual(snapshot(after))
    const restored = await undo(s.db, after, del)
    expect(snapshot(await reload(s.db))).toEqual(snapshot(restored))
    expect(snapshot(restored)).toEqual(snapshot(p))
  })

  it('removing a node from the network does not delete the code; deleting the network does not delete the relations', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Uno', [s.carga.id, s.estres.id])
    p = await run(s.db, p, g)
    p = await run(s.db, p, cmdConnect(p, g.graphId, vOf(p, g.graphId, s.carga.id).id, vOf(p, g.graphId, s.estres.id).id, 'es causa de'))
    const rm = await run(s.db, p, cmdRemoveVertex(p, g.graphId, vOf(p, g.graphId, s.carga.id).id))
    expect(rm.graphs[g.graphId].vertices).toHaveLength(1)
    expect(rm.graphs[g.graphId].edges).toHaveLength(0)
    expect(rm.codes[s.carga.id]).toBeDefined()
    expect(Object.keys(rm.links)).toHaveLength(1)
    const gone = await run(s.db, rm, cmdDeleteGraph(rm, g.graphId))
    expect(gone.graphs).toEqual({})
    expect(Object.keys(gone.links)).toHaveLength(1)
    expect(cmdRenameGraph(p, g.graphId, '  ')).toBeNull()
    expect((await run(s.db, p, cmdRenameGraph(p, g.graphId, 'Nueva'))).graphs[g.graphId].name).toBe('Nueva')
  })

  it('deleting a code, a memo or a document removes them from the networks (and undoing brings them back)', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Todo', [s.carga.id, s.estres.id, s.memoId, s.doc.id, s.quoteId])
    p = await run(s.db, p, g)
    p = await run(s.db, p, cmdConnect(p, g.graphId, vOf(p, g.graphId, s.carga.id).id, vOf(p, g.graphId, s.estres.id).id, 'es causa de'))
    p = await run(s.db, p, cmdConnect(p, g.graphId, vOf(p, g.graphId, s.memoId).id, vOf(p, g.graphId, s.estres.id).id, 'explica'))

    for (const cmd of [cmdDeleteCode(p, s.carga.id)!, cmdDeleteMemo(p, s.memoId)!, cmdDeleteSource(p, s.doc.id)!]) {
      const after = await run(s.db, p, cmd)
      const reps = after.graphs[g.graphId].vertices.map((v) => v.representedId)
      expect(reps.every((r) => r && (after.codes[r] || after.notes[r] || after.sources[r] || after.selections[r]))).toBe(true)
      const vids = new Set(after.graphs[g.graphId].vertices.map((v) => v.id))
      expect(after.graphs[g.graphId].edges.every((e) => vids.has(e.fromVertexId) && vids.has(e.toVertexId))).toBe(true)
      expect(after.graphs[g.graphId].edges.every((e) => !e.representedId || after.links[e.representedId])).toBe(true)
      expect(snapshot(await reload(s.db))).toEqual(snapshot(after))
      const back = await undo(s.db, after, cmd)
      expect(snapshot(back)).toEqual(snapshot(p))
      expect(snapshot(await reload(s.db))).toEqual(snapshot(p))
    }
    // the document takes the quote with it too
    const noDoc = applyDel(p, cmdDeleteSource(p, s.doc.id)!)
    expect(noDoc.graphs[g.graphId].vertices.map((v) => v.representedId)).not.toContain(s.quoteId)
  })

  it('merging codes moves the node to the target and leaves no repeated arrows or arrows to itself', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Fusión', [s.carga.id, s.estres.id, s.lider.id])
    p = await run(s.db, p, g)
    const v = (id: string) => vOf(p, g.graphId, id).id
    p = await run(s.db, p, cmdConnect(p, g.graphId, v(s.carga.id), v(s.estres.id), 'es causa de'))
    p = await run(s.db, p, cmdConnect(p, g.graphId, v(s.lider.id), v(s.estres.id), 'reduce'))
    // Another network where Estrés is missing: the Carga node becomes Estrés.
    const g2 = cmdCreateGraph(p, 'Sola', [s.carga.id, s.lider.id])
    p = await run(s.db, p, g2)

    const merge = cmdMergeCodes(p, s.carga.id, s.estres.id)!
    const after = await run(s.db, p, merge)
    const gr = after.graphs[g.graphId]
    expect(gr.vertices.map((x) => vertexLabel(after, x)).sort()).toEqual(['Estrés', 'Liderazgo'])
    expect(gr.edges.map((e) => edgeInfo(after, e).name)).toEqual(['reduce'])
    expect(after.graphs[g2.graphId].vertices.map((x) => vertexLabel(after, x)).sort()).toEqual(['Estrés', 'Liderazgo'])
    expect(after.graphs[g2.graphId].edges.map((e) => edgeInfo(after, e).name)).toEqual(['reduce'])
    expect(snapshot(await reload(s.db))).toEqual(snapshot(after))
    expect(snapshot(await undo(s.db, after, merge))).toEqual(snapshot(p))
  })

  it('arranging automatically separates the nodes and is deterministic', async () => {
    const s = await sample()
    let p = s.p
    const ids = [s.carga.id, s.estres.id, s.lider.id, s.apoyo.id, s.memoId]
    const g = cmdCreateGraph(p, 'Orden', ids)
    p = await run(s.db, p, g)
    // all piled up on the same point
    p = await run(s.db, p, cmdMoveVertices(p, g.graphId, p.graphs[g.graphId].vertices.map((x) => ({ id: x.id, x: 0, y: 0 }))))
    const cmd = cmdAutoLayout(p, g.graphId)!
    const after = await run(s.db, p, cmd)
    const vs = after.graphs[g.graphId].vertices
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) {
        const overlap = Math.abs(vs[i].x1 - vs[j].x1) < 260 && Math.abs(vs[i].y1 - vs[j].y1) < 48
        expect(overlap).toBe(false)
      }
    expect(autoLayout(after, after.graphs[g.graphId]).vertices).toEqual(autoLayout(p, p.graphs[g.graphId]).vertices)
    expect(Math.min(...vs.map((x) => x.x1))).toBe(0)
  })

  it('arranging leaves a small network compact: connected nodes end up close', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Cadena', [s.carga.id, s.estres.id, s.lider.id])
    p = await run(s.db, p, g)
    const v = (id: string) => vOf(p, g.graphId, id).id
    p = await run(s.db, p, cmdConnect(p, g.graphId, v(s.carga.id), v(s.estres.id), 'es causa de'))
    p = await run(s.db, p, cmdConnect(p, g.graphId, v(s.lider.id), v(s.estres.id), 'reduce'))
    const after = await run(s.db, p, cmdAutoLayout(p, g.graphId) ?? { label: 'x', do: [], undo: [] })
    const vs = after.graphs[g.graphId].vertices
    const w = Math.max(...vs.map((x) => x.x1)) - Math.min(...vs.map((x) => x.x1))
    const h = Math.max(...vs.map((x) => x.y1)) - Math.min(...vs.map((x) => x.y1))
    // it fits comfortably on a laptop screen (and is not a very long column)
    expect(w).toBeLessThan(900)
    expect(h).toBeLessThan(500)
  })

  it('arranging a network without relations leaves a compact grid, with each connected group apart', async () => {
    const s = await sample()
    const vertex = (i: number) => ({ id: `v${i}`, name: `Código ${i}`, x1: 0, y1: 0 })
    // 11 loose codes (e.g. a category with its subcodes): they used to repel each other until they were 5,000 px apart
    const loose = autoLayout(s.p, { id: 'g', name: 'Sueltos', vertices: Array.from({ length: 11 }, (_, i) => vertex(i)), edges: [] })
    const span = (vs: { x1: number; y1: number }[]) => ({
      w: Math.max(...vs.map((x) => x.x1)) - Math.min(...vs.map((x) => x.x1)),
      h: Math.max(...vs.map((x) => x.y1)) - Math.min(...vs.map((x) => x.y1)),
    })
    expect(span(loose.vertices).w).toBeLessThan(1300)
    expect(span(loose.vertices).h).toBeLessThan(400)
    // A connected pair + 4 loose ones: the pair ends up close and nobody overlaps.
    const mixed = autoLayout(s.p, {
      id: 'g2',
      name: 'Mixta',
      vertices: Array.from({ length: 6 }, (_, i) => vertex(i)),
      edges: [{ id: 'e', fromVertexId: 'v0', toVertexId: 'v1' }],
    }).vertices
    expect(Math.hypot(mixed[0].x1 - mixed[1].x1, mixed[0].y1 - mixed[1].y1)).toBeLessThan(450)
    for (let i = 0; i < mixed.length; i++)
      for (let j = i + 1; j < mixed.length; j++) expect(Math.abs(mixed[i].x1 - mixed[j].x1) < 260 && Math.abs(mixed[i].y1 - mixed[j].y1) < 48).toBe(false)
  })

  it('the network and its relations travel in the .qdpx (valid against the XSD) and come back the same', async () => {
    const s = await sample()
    let p = s.p
    const g = cmdCreateGraph(p, 'Exportable', [s.carga.id, s.estres.id, s.memoId])
    p = await run(s.db, p, g)
    p = await run(s.db, p, cmdConnect(p, g.graphId, vOf(p, g.graphId, s.carga.id).id, vOf(p, g.graphId, s.estres.id).id, 'es causa de'))
    p = await run(s.db, p, cmdConnect(p, g.graphId, vOf(p, g.graphId, s.memoId).id, vOf(p, g.graphId, s.carga.id).id, 'explica', 'Associative'))
    const out = await exportQdpx(p, noFiles)
    if (hasXsdValidator) expect(validateXsd(out.xml, 'Project.xsd')).toBe('')
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    const bg = back.graphs[g.graphId]
    expect(bg.name).toBe('Exportable')
    expect(bg.vertices.map((v) => [vertexLabel(back, v), v.x1, v.y1])).toEqual(p.graphs[g.graphId].vertices.map((v) => [vertexLabel(p, v), v.x1, v.y1]))
    expect(bg.edges.map((e) => edgeInfo(back, e)).map((i) => [i.name, i.direction])).toEqual([
      ['es causa de', 'OneWay'],
      ['explica', 'Associative'],
    ])
  })
})

function applyDel(p: Project, cmd: { do: import('./ops.ts').Op[] }): Project {
  return applyOpsSync(p, cmd.do)
}
import { applyOps as applyOpsSync } from './ops.ts'
