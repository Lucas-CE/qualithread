import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { importRefiQda } from '../qdpx/import.ts'
import type { Db } from './db.ts'
import { opsToSql } from './ops.ts'
import { cmdAddCoding, cmdCreateMemo, cmdCreateQuotation, cmdCreateTextQuotation, cmdDeleteCode, cmdDeleteMemo, cmdDeleteQuotation, cmdRemoveCoding, cmdUpdateCode, cmdUpdateMemo, cmdUpdateQuotation, cmdUpdateRegion, cmdAddSources, cmdDeleteSource, cmdUpdateSource, combine, makeCode, makeTextSource } from './commands.ts'
import { loadProject, readInfo, saveProject } from './persist.ts'
import { EXTERNAL, FIXTURES, imported, nodeDb, run, snapshot, undo } from './testkit.ts'

describe('save and load', () => {
  it('our own example comes back identical', async () => {
    const p = await imported(join(FIXTURES, 'ejemplo-spec.qdpx'))
    const db = nodeDb()
    await saveProject(db, p, 'proyecto-1')
    const { project: back, projectId } = await loadProject(db)
    expect(projectId).toBe('proyecto-1')
    expect(snapshot(back)).toEqual(snapshot(p))
    expect(back.report.counts).toEqual(p.report.counts)
    const info = await readInfo(db)
    expect(info).toMatchObject({ name: p.name, documents: 1, quotations: 2, codes: 3, memos: 1 })
  })

  it.skipIf(!existsSync(join(EXTERNAL, 'atlas26-mac-imbustai.qdpx')))('la exportación real de ATLAS.ti vuelve idéntica', async () => {
    const p = await imported(join(EXTERNAL, 'atlas26-mac-imbustai.qdpx'))
    const db = nodeDb()
    await saveProject(db, p, 'x')
    const { project: back } = await loadProject(db)
    expect(snapshot(back)).toEqual(snapshot(p))
  })

  it.skipIf(!existsSync(join(EXTERNAL, 'nvivo12-win-oltas.qdpx')))('la exportación real de NVivo vuelve idéntica', async () => {
    const p = await imported(join(EXTERNAL, 'nvivo12-win-oltas.qdpx'))
    const db = nodeDb()
    await saveProject(db, p, 'x')
    const { project: back } = await loadProject(db)
    expect(snapshot(back)).toEqual(snapshot(p))
  })
})

describe('code on top and undo', () => {
  async function setup() {
    const p = await imported(join(FIXTURES, 'ejemplo-spec.qdpx'))
    const db = nodeDb()
    await saveProject(db, p, 'p')
    return { p, db }
  }
  const reload = async (db: Db) => (await loadProject(db)).project

  it('creating a quote with a new code is saved, and undoing deletes it without a trace', async () => {
    const { p: p0, db } = await setup()
    const docId = p0.sourceOrder[0]
    const text = p0.sources[docId].text!
    const start = text.indexOf('carga laboral')
    const code = makeCode('Carga laboral (nuevo)')
    const cmd = cmdCreateTextQuotation(p0, {}, docId, start, start + 'carga laboral'.length, [code.id], [code])

    const p1 = await run(db, p0, cmd)
    const q = p1.selections[cmd.quotationId]
    expect(q.name).toBe('carga laboral')
    expect(q.codingIds.map((id) => p1.codings[id].codeId)).toEqual([code.id])
    expect(p1.rootCodeIds).toContain(code.id)
    expect(p1.sources[docId].selectionIds).toContain(q.id)
    // what was saved matches memory
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    // the previous project was not touched
    expect(p0.selections[cmd.quotationId]).toBeUndefined()

    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('add and remove codes of an existing quote', async () => {
    const { p: p0, db } = await setup()
    const qId = Object.values(p0.selections).find((s) => s.anchor.kind === 'text')!.id
    const other = Object.values(p0.codes).find((c) => c.isCodable && !p0.selections[qId].codingIds.some((cid) => p0.codings[cid].codeId === c.id))!
    const add = cmdAddCoding(p0, {}, qId, other.id)!
    const p1 = await run(db, p0, add)
    expect(p1.selections[qId].codingIds).toHaveLength(p0.selections[qId].codingIds.length + 1)
    expect(cmdAddCoding(p1, {}, qId, other.id)).toBeNull() // does not duplicate

    const codingId = p1.selections[qId].codingIds[0]
    const rm = cmdRemoveCoding(p1, codingId)!
    const p2 = await run(db, p1, rm)
    expect(p2.codings[codingId]).toBeUndefined()
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))

    const p3 = await undo(db, await undo(db, p2, rm), add)
    expect(snapshot(p3)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('renaming a code does NOT delete its codings (INSERT OR REPLACE bug)', async () => {
    const { p: p0, db } = await setup()
    const coded = Object.values(p0.codings)[0].codeId
    const before = Object.values(p0.codings).filter((c) => c.codeId === coded).length
    const p1 = await run(db, p0, cmdUpdateCode(p0, coded, { name: 'Renombrado', color: '#123456', description: 'Nueva definición' }))
    const back = await reload(db)
    expect(back.codes[coded]).toMatchObject({ name: 'Renombrado', color: '#123456', description: 'Nueva definición' })
    expect(Object.values(back.codings).filter((c) => c.codeId === coded)).toHaveLength(before)
    expect(snapshot(back)).toEqual(snapshot(p1))
  })

  it('editing the comment of a quote does not delete its codings', async () => {
    const { p: p0, db } = await setup()
    const q = Object.values(p0.selections).find((s) => s.codingIds.length > 0)!
    const p1 = await run(db, p0, cmdUpdateQuotation(p0, q.id, { description: 'Comentario nuevo' }))
    const back = await reload(db)
    expect(back.selections[q.id].description).toBe('Comentario nuevo')
    expect(back.selections[q.id].codingIds).toHaveLength(q.codingIds.length)
    expect(snapshot(back)).toEqual(snapshot(p1))
  })

  it('deleting a quote with a memo and undoing restores it completely', async () => {
    const { p: p0, db } = await setup()
    const q = Object.values(p0.selections).find((s) => s.noteIds.length > 0 && s.codingIds.length > 0)!
    const cmd = cmdDeleteQuotation(p0, q.id)!
    const p1 = await run(db, p0, cmd)
    expect(p1.selections[q.id]).toBeUndefined()
    expect(Object.values(p1.codings).some((c) => c.selectionId === q.id)).toBe(false)
    expect(p1.notes[q.noteIds[0]]).toBeDefined() // the memo is kept
    expect(p1.notes[q.noteIds[0]].targetIds).not.toContain(q.id)
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('deleting a category moves its subcodes up and removes codings; undoing restores', async () => {
    const { p: p0, db } = await setup()
    const cat = Object.values(p0.codes).find((c) => c.childIds.length > 0)!
    const child = p0.codes[cat.childIds[0]]
    const cmd = cmdDeleteCode(p0, cat.id)!
    const p1 = await run(db, p0, cmd)
    expect(p1.codes[cat.id]).toBeUndefined()
    expect(p1.codes[child.id].parentId).toBe(cat.parentId)
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('deleting a code with codings: the quotes stay as free quotes', async () => {
    const { p: p0, db } = await setup()
    const coding = Object.values(p0.codings)[0]
    const cmd = cmdDeleteCode(p0, coding.codeId)!
    const p1 = await run(db, p0, cmd)
    expect(p1.selections[coding.selectionId]).toBeDefined()
    expect(p1.codings[coding.id]).toBeUndefined()
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    expect(snapshot(await undo(db, p1, cmd))).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('memos: create one linked to a quote, edit, delete and undo', async () => {
    const { p: p0, db } = await setup()
    const q = Object.values(p0.selections)[0]
    const create = cmdCreateMemo({}, 'Memo nuevo', q.id)
    const p1 = await run(db, p0, create)
    expect(p1.selections[q.id].noteIds).toContain(create.noteId)
    const p2 = await run(db, p1, cmdUpdateMemo(p1, create.noteId, { text: 'Idea: la noche es el único tiempo libre.' }))
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
    const del = cmdDeleteMemo(p2, create.noteId)!
    const p3 = await run(db, p2, del)
    expect(p3.notes[create.noteId]).toBeUndefined()
    expect(p3.selections[q.id].noteIds).not.toContain(create.noteId)
    expect(snapshot(await reload(db))).toEqual(snapshot(p3))
    const p4 = await undo(db, p3, del)
    expect(snapshot(p4)).toEqual(snapshot(p2))
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
  })

  it('the project memo is deleted and restored correctly', async () => {
    const { p: p0, db } = await setup()
    const noteId = p0.projectNoteIds[0] ?? Object.keys(p0.notes)[0]
    const del = cmdDeleteMemo(p0, noteId)!
    const p1 = await run(db, p0, del)
    expect(p1.projectNoteIds).not.toContain(noteId)
    const p2 = await undo(db, p1, del)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('every change stays in the event log', async () => {
    const { p: p0, db } = await setup()
    const code = makeCode('X')
    await run(db, p0, cmdCreateTextQuotation(p0, {}, p0.sourceOrder[0], 0, 5, [code.id], [code]))
    const log = await db.all('SELECT label, ops_json FROM event_log')
    expect(log).toHaveLength(1)
    expect(String(log[0].label)).toContain('Code with X')
    expect(JSON.parse(String(log[0].ops_json)).length).toBe(3)
  })

  it('the new quote keeps a copy of its text and goes after the imported ones', async () => {
    const { p: p0, db } = await setup()
    const docId = p0.sourceOrder[0]
    const text = p0.sources[docId].text!
    const cmd = cmdCreateTextQuotation(p0, {}, docId, 0, 12, [])
    await db.batch(opsToSql(cmd.do, cmd.label, (sid) => p0.sources[sid]?.text))
    const [row] = await db.all('SELECT text_snapshot, sort FROM quotation WHERE id = ?', [cmd.quotationId])
    expect(row.text_snapshot).toBe(text.slice(0, 12))
    const [max] = await db.all('SELECT MAX(sort) AS m FROM quotation WHERE id <> ?', [cmd.quotationId])
    expect(Number(row.sort)).toBeGreaterThan(Number(max.m))
    const back = await reload(db)
    expect(back.sources[docId].selectionIds.at(-1)).toBe(cmd.quotationId)
  })

  it('several combined commands are undone as a single step', async () => {
    const { p: p0, db } = await setup()
    const docId = p0.sourceOrder[0]
    const a = cmdCreateTextQuotation(p0, {}, docId, 0, 5, [])
    const p1 = await run(db, p0, a)
    const b = cmdCreateTextQuotation(p1, {}, docId, 10, 15, [])
    const p2 = await run(db, p1, b)
    const both = combine('Eliminar citas', [cmdDeleteQuotation(p2, a.quotationId), cmdDeleteQuotation(p2, b.quotationId), null])!
    expect(both.do).toHaveLength(2)
    const p3 = await run(db, p2, both)
    expect(snapshot(p3)).toEqual(snapshot(p0))
    const p4 = await undo(db, p3, both)
    expect(snapshot(p4)).toEqual(snapshot(p2))
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
    expect(combine('nada', [null, null])).toBeNull()
  })

  it('add an interview, code it, rename it, delete it and undo: everything persists', async () => {
    const { p: p0, db } = await setup()
    const s = makeTextSource({}, 'Entrevista 2', 'Primera respuesta.\nSegunda respuesta.')
    s.richFile = { declaredPath: 'Entrevista 2.docx', scheme: 'internal', zipEntry: `local/${s.id}.docx`, status: 'ok' }
    const add = cmdAddSources([s])!
    const p1 = await run(db, p0, add)
    expect(p1.sourceOrder.at(-1)).toBe(s.id)
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))

    const code = makeCode('Respuesta')
    const q = cmdCreateTextQuotation(p1, {}, s.id, 0, 8, [code.id], [code])
    const p2 = await run(db, p1, q)
    const memo = cmdCreateMemo({}, 'Sobre la entrevista', s.id)
    const p3 = await run(db, p2, memo)
    const memo2 = cmdCreateMemo({}, 'Sobre la cita', q.quotationId)
    const p4 = await run(db, p3, memo2)
    const p5 = await run(db, p4, cmdUpdateSource(p4, s.id, { name: 'Entrevista 2 (Ana)' }))
    expect(p5.sources[s.id].selectionIds).toEqual([q.quotationId])
    expect(snapshot(await reload(db))).toEqual(snapshot(p5))

    const del = cmdDeleteSource(p5, s.id)!
    const p6 = await run(db, p5, del)
    expect(p6.sources[s.id]).toBeUndefined()
    expect(p6.sourceOrder).not.toContain(s.id)
    expect(p6.selections[q.quotationId]).toBeUndefined()
    expect(Object.values(p6.codings).some((c) => c.selectionId === q.quotationId)).toBe(false)
    expect(p6.notes[memo.noteId].targetIds).toEqual([])
    expect(p6.codes[code.id]).toBeDefined()
    expect(snapshot(await reload(db))).toEqual(snapshot(p6))

    const p7 = await undo(db, p6, del)
    expect(snapshot(p7)).toEqual(snapshot(p5))
    expect(snapshot(await reload(db))).toEqual(snapshot(p5))

    // undoing the addition (after undoing the rest) leaves the project as at the start
    let p = p7
    for (const c of [cmdUpdateSource(p4, s.id, { name: 'Entrevista 2 (Ana)' })!, memo2, memo, q, add]) p = await undo(db, p, c)
    expect(snapshot(p)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('deleting a document and undoing puts it back in its place in the list (in the database too)', async () => {
    const { p: p0, db } = await setup()
    const extra = makeTextSource({}, 'Entrevista nueva', 'Texto de la entrevista.')
    const pA = await run(db, p0, cmdAddSources([extra]))
    const first = pA.sourceOrder[0]
    expect(pA.sourceOrder).toEqual([first, extra.id])
    const del = cmdDeleteSource(pA, first)!
    const pB = await run(db, pA, del)
    expect(pB.sourceOrder).toEqual([extra.id])
    const pC = await undo(db, pB, del)
    expect(pC.sourceOrder).toEqual([first, extra.id])
    expect(snapshot(pC)).toEqual(snapshot(pA))
    expect((await reload(db)).sourceOrder).toEqual([first, extra.id])
    expect(snapshot(await reload(db))).toEqual(snapshot(pA))
  })

  it('new regions in PDF and image: they are saved, come back identical, are exported and undoing deletes them', async () => {
    const p0 = await imported(join(FIXTURES, 'regiones.qdpx'))
    const db = nodeDb()
    await saveProject(db, p0, 'p')
    const pdf = Object.values(p0.sources).find((x) => x.kind === 'pdf')!
    const img = Object.values(p0.sources).find((x) => x.kind === 'picture')!
    const code = makeCode('Región nueva')
    const a = cmdCreateQuotation(p0, {}, pdf.id, { kind: 'pdf', page: 2, x1: 290, y1: 90, x2: 460, y2: 200 }, 'Región 9 (página 3)', [code.id], [code])
    const p1 = await run(db, p0, a)
    const b = cmdCreateQuotation(p1, {}, img.id, { kind: 'picture', x1: 250, y1: 150, x2: 450, y2: 290 }, 'Región 2', [code.id])
    const p2 = await run(db, p1, b)
    expect(a.label).toBe('Code (region) with Región nueva')
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
    expect(p2.selections[b.quotationId].anchor).toEqual({ kind: 'picture', x1: 250, y1: 150, x2: 450, y2: 290 })

    // they go out in the export with their coordinates and come back in the same
    const { exportQdpx, verifyExport } = await import('../qdpx/export.ts')
    const r = await importRefiQda({ fileName: 'regiones.qdpx', data: readFileSync(join(FIXTURES, 'regiones.qdpx')) })
    const out = await exportQdpx(p2, r.archive)
    expect(out.xml).toContain('page="2" firstX="290" firstY="90" secondX="460" secondY="200"')
    expect(out.xml).toContain('firstX="250" firstY="150" secondX="450" secondY="290"')
    expect((await verifyExport(p2, out.bytes)).ok).toBe(true)

    const p3 = await undo(db, await undo(db, p2, b), a)
    expect(snapshot(p3)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('move and adjust a region: it is saved, keeps codes and order, renames if asked, and can be undone', async () => {
    const p0 = await imported(join(FIXTURES, 'regiones.qdpx'))
    const db = nodeDb()
    await saveProject(db, p0, 'p')
    const q = Object.values(p0.selections).find((x) => x.name === 'puntualidad')!
    const a = q.anchor as Extract<typeof q.anchor, { kind: 'pdf' }>
    expect(cmdUpdateRegion(p0, q.id, a)).toBeNull() // without changes there is no undo step

    const mv = cmdUpdateRegion(p0, q.id, { ...a, x1: a.x1 + 5, x2: a.x2 + 5 })!
    expect(mv.label).toBe('Move region “puntualidad”')
    const p1 = await run(db, p0, mv)
    const rs = cmdUpdateRegion(p1, q.id, { ...p1.selections[q.id].anchor as typeof a, x2: a.x2 + 40 }, 'puntualidad. La sesión')!
    expect(rs.label).toBe('Adjust region “puntualidad. La sesión”')
    const p2 = await run(db, p1, rs)
    const saved = await reload(db)
    expect(snapshot(saved)).toEqual(snapshot(p2))
    expect(saved.selections[q.id].anchor).toEqual({ ...a, x1: a.x1 + 5, x2: a.x2 + 40 })
    expect(saved.selections[q.id].name).toBe('puntualidad. La sesión')
    expect(saved.selections[q.id].codingIds).toEqual(q.codingIds)
    // it stays in the same place in the document's list
    const src = Object.values(saved.sources).find((x) => x.id === q.sourceId)!
    expect(src.selectionIds.indexOf(q.id)).toBe(p0.sources[q.sourceId].selectionIds.indexOf(q.id))

    const p3 = await undo(db, await undo(db, p2, rs), mv)
    expect(snapshot(p3)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })
})
