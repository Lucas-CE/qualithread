import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { newProject, type Project } from '../qdpx/model.ts'
import type { Db } from './db.ts'
import { cmdAddCoding, cmdAddSources, cmdCreateCode, cmdCreateMemo, cmdCreateSet, cmdCreateTextQuotation, cmdCreateVariable, cmdDeleteCode, cmdDeleteSet, cmdDeleteSource, cmdDeleteVariable, cmdMergeCodes, cmdSetVariableValue, cmdToggleSetMember, cmdUpdateProject, cmdUpdateSet, makeCode, makeSet, makeTextSource, makeVariable, mergeTargets, parseVariableValue } from './commands.ts'
import { loadProject, readInfo, saveProject } from './persist.ts'
import { FIXTURES, imported, nodeDb, run, snapshot, undo } from './testkit.ts'

const reload = async (db: Db) => (await loadProject(db)).project

async function fresh(): Promise<{ p: Project; db: Db }> {
  const db = nodeDb()
  const p = newProject('  Tesis docentes  ')
  await saveProject(db, p, 'nuevo')
  return { p, db }
}

/** Project with two interviews, three codes and quotes, built from scratch. */
async function sample() {
  const { p: p0, db } = await fresh()
  const a = makeTextSource({}, 'Entrevista A', 'La carga laboral es alta. El liderazgo ayuda. La carga no baja.')
  const b = makeTextSource({}, 'Entrevista B', 'Sin liderazgo no hay equipo. La carga es mucha.')
  let p = await run(db, p0, cmdAddSources([a, b]))
  const carga = makeCode('Carga')
  const sobrecarga = makeCode('Sobrecarga')
  const lider = makeCode('Liderazgo')
  for (const c of [carga, sobrecarga, lider]) p = await run(db, p, cmdCreateCode(c))
  const quote = (src: typeof a, text: string, codeIds: string[]) => {
    const start = src.text!.indexOf(text)
    return cmdCreateTextQuotation(p, {}, src.id, start, start + text.length, codeIds)
  }
  const q1 = quote(a, 'La carga laboral es alta.', [carga.id, sobrecarga.id])
  p = await run(db, p, q1)
  const q2 = quote(a, 'La carga no baja.', [sobrecarga.id])
  p = await run(db, p, q2)
  const q3 = quote(b, 'Sin liderazgo no hay equipo.', [lider.id])
  p = await run(db, p, q3)
  const q4 = quote(b, 'La carga es mucha.', [carga.id])
  p = await run(db, p, q4)
  return { p, db, a, b, carga, sobrecarga, lider, q: [q1, q2, q3, q4].map((c) => c.quotationId) }
}

describe('new project', () => {
  it('is created empty, saved and comes back the same', async () => {
    const { p, db } = await fresh()
    expect(p.name).toBe('Tesis docentes')
    expect(p.report.kind).toBe('nuevo')
    const back = await reload(db)
    expect(snapshot(back)).toEqual(snapshot(p))
    expect(await readInfo(db)).toMatchObject({ name: 'Tesis docentes', documents: 0, quotations: 0, codes: 0, memos: 0 })
  })

  it('an empty name becomes "Untitled project"', () => {
    expect(newProject('   ').name).toBe('Untitled project')
  })

  it('renaming and describing the project is saved and can be undone', async () => {
    const { p: p0, db } = await fresh()
    expect(cmdUpdateProject(p0, { name: 'Tesis docentes' })).toBeNull()
    expect(cmdUpdateProject(p0, { name: '   ' })).toBeNull()
    const cmd = cmdUpdateProject(p0, { name: 'Tesis: docentes rurales', description: 'Doctorado en educación' })!
    const p1 = await run(db, p0, cmd)
    const back = await reload(db)
    expect(back.name).toBe('Tesis: docentes rurales')
    expect(back.description).toBe('Doctorado en educación')
    expect((await readInfo(db))?.name).toBe('Tesis: docentes rurales')
    expect(snapshot(back)).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, cmd)
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
    expect(p2.name).toBe('Tesis docentes')
  })

  it('you can work entirely from scratch: documents, codes and quotes', async () => {
    const { p, db } = await sample()
    expect(p.sourceOrder).toHaveLength(2)
    expect(Object.keys(p.selections)).toHaveLength(4)
    expect(snapshot(await reload(db))).toEqual(snapshot(p))
  })
})

describe('merge codes', () => {
  it('moves the quotes without duplicating, is saved and can be undone completely', async () => {
    const { p: p0, db, carga, sobrecarga, q } = await sample()
    const cmd = cmdMergeCodes(p0, sobrecarga.id, carga.id)!
    // q1 already had Carga: it is not duplicated. Only q2 moves.
    expect(cmd.label).toBe('Merge Sobrecarga into Carga (1 quote moved)')
    const p1 = await run(db, p0, cmd)
    expect(p1.codes[sobrecarga.id]).toBeUndefined()
    const codesOf = (pp: Project, qid: string) => pp.selections[qid].codingIds.map((id) => pp.codings[id].codeId)
    expect(codesOf(p1, q[0])).toEqual([carga.id])
    expect(codesOf(p1, q[1])).toEqual([carga.id])
    expect(Object.values(p1.codings).filter((c) => c.codeId === carga.id)).toHaveLength(3)
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))

    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(snapshot(p0))
    expect(snapshot(await reload(db))).toEqual(snapshot(p0))
  })

  it('takes subcodes, memos, groups, links and definition to the target', async () => {
    const { p: s0, db, carga, sobrecarga, lider } = await sample()
    let p = s0
    const hijo = makeCode('Horas extra', sobrecarga.id)
    p = await run(db, p, cmdCreateCode(hijo))
    const memo = cmdCreateMemo({}, 'Idea sobre sobrecarga', sobrecarga.id)
    p = await run(db, p, memo)
    const g = makeSet('Condiciones', { codeIds: [sobrecarga.id, carga.id] })
    p = await run(db, p, cmdCreateSet(g))
    p = await run(db, p, { label: 'definir', do: [{ op: 'putCode', code: { ...p.codes[sobrecarga.id], description: 'Exceso de trabajo' } }], undo: [] })
    // link Sobrecarga → Liderazgo and another between the two being merged
    const l1 = { id: 'l1', name: 'afecta', direction: 'OneWay' as const, originId: sobrecarga.id, targetId: lider.id, noteIds: [] }
    const l2 = { id: 'l2', direction: 'Associative' as const, originId: carga.id, targetId: sobrecarga.id, noteIds: [] }
    p = await run(db, p, { label: 'vínculos', do: [{ op: 'putLink', l: l1 }, { op: 'putLink', l: l2 }], undo: [] })
    const before = p

    expect(mergeTargets(p, sobrecarga.id).map((c) => c.id)).not.toContain(hijo.id) // not inside a descendant
    expect(cmdMergeCodes(p, sobrecarga.id, hijo.id)).toBeNull()

    const cmd = cmdMergeCodes(p, sobrecarga.id, carga.id)!
    const p1 = await run(db, p, cmd)
    expect(p1.codes[hijo.id].parentId).toBe(carga.id)
    expect(p1.codes[carga.id].childIds).toEqual([hijo.id])
    expect(p1.codes[carga.id].noteIds).toEqual([memo.noteId])
    expect(p1.notes[memo.noteId].targetIds).toEqual([carga.id])
    expect(p1.codes[carga.id].description).toBe('Exceso de trabajo')
    expect(p1.sets[g.id].codeIds).toEqual([carga.id])
    expect(p1.links.l1).toMatchObject({ originId: carga.id, targetId: lider.id })
    expect(p1.links.l2).toBeUndefined()
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))

    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(snapshot(before))
    expect(snapshot(await reload(db))).toEqual(snapshot(before))
  })

  it('with two definitions, joins both', async () => {
    const { p: p0, db, carga, lider } = await sample()
    let p = await run(db, p0, { label: 'x', do: [{ op: 'putCode', code: { ...p0.codes[carga.id], description: 'Trabajo' } }], undo: [] })
    p = await run(db, p, { label: 'y', do: [{ op: 'putCode', code: { ...p.codes[lider.id], description: 'Guía' } }], undo: [] })
    const p1 = await run(db, p, cmdMergeCodes(p, lider.id, carga.id))
    expect(p1.codes[carga.id].description).toBe('Trabajo\n\nLiderazgo: Guía')
  })
})

describe('groups', () => {
  it('create, add and remove members, rename and delete, all with undo', async () => {
    const { p: p0, db, a, b, carga } = await sample()
    const g = makeSet('Mujeres')
    const create = cmdCreateSet(g)
    let p = await run(db, p0, create)
    const addA = cmdToggleSetMember(p, g.id, 'sourceIds', a.id)!
    expect(addA.label).toBe('Add to group Mujeres')
    p = await run(db, p, addA)
    p = await run(db, p, cmdToggleSetMember(p, g.id, 'sourceIds', b.id))
    const rm = cmdToggleSetMember(p, g.id, 'sourceIds', a.id)!
    expect(rm.label).toBe('Remove from group Mujeres')
    p = await run(db, p, rm)
    p = await run(db, p, cmdUpdateSet(p, g.id, { name: 'Docentes mujeres', description: 'Entrevistas a profesoras' }))
    expect(p.sets[g.id]).toMatchObject({ name: 'Docentes mujeres', sourceIds: [b.id] })
    expect(snapshot(await reload(db))).toEqual(snapshot(p))

    const del = cmdDeleteSet(p, g.id)!
    const p1 = await run(db, p, del)
    expect(p1.sets[g.id]).toBeUndefined()
    expect((await reload(db)).sets[g.id]).toBeUndefined()
    const p2 = await undo(db, p1, del)
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
    expect(cmdToggleSetMember(p2, 'no-existe', 'codeIds', carga.id)).toBeNull()
  })

  it('deleting a document or a code takes them out of their groups (and undoing brings them back)', async () => {
    const { p: p0, db, a, b, carga } = await sample()
    const g = makeSet('Todo', { sourceIds: [a.id, b.id], codeIds: [carga.id] })
    const p1 = await run(db, p0, cmdCreateSet(g))
    const delDoc = cmdDeleteSource(p1, a.id)!
    const p2 = await run(db, p1, delDoc)
    expect(p2.sets[g.id].sourceIds).toEqual([b.id])
    const delCode = cmdDeleteCode(p2, carga.id)!
    const p3 = await run(db, p2, delCode)
    expect(p3.sets[g.id].codeIds).toEqual([])
    expect(snapshot(await reload(db))).toEqual(snapshot(p3))
    const p4 = await undo(db, await undo(db, p3, delCode), delDoc)
    expect(snapshot(p4)).toEqual(snapshot(p1))
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
  })
})

describe('document variables', () => {
  it('create, set values, change and delete, with undo', async () => {
    const { p: p0, db, a, b } = await sample()
    const edad = makeVariable('Edad', 'Integer')
    const genero = makeVariable('Género')
    let p = await run(db, p0, cmdCreateVariable(edad))
    p = await run(db, p, cmdCreateVariable(genero))
    p = await run(db, p, cmdSetVariableValue(p, a.id, edad.id, 42))
    p = await run(db, p, cmdSetVariableValue(p, b.id, edad.id, 35))
    p = await run(db, p, cmdSetVariableValue(p, a.id, genero.id, 'Mujer'))
    expect(cmdSetVariableValue(p, a.id, edad.id, 42)).toBeNull() // same value: there is no undo step
    const back = await reload(db)
    expect(back.sources[a.id].variableValues).toEqual([
      { variableId: edad.id, value: 42 },
      { variableId: genero.id, value: 'Mujer' },
    ])
    expect(snapshot(back)).toEqual(snapshot(p))

    // clear a value
    p = await run(db, p, cmdSetVariableValue(p, a.id, genero.id, null))
    expect(p.sources[a.id].variableValues).toEqual([{ variableId: edad.id, value: 42 }])

    const before = p
    const del = cmdDeleteVariable(p, edad.id)!
    const p1 = await run(db, p, del)
    expect(p1.variables[edad.id]).toBeUndefined()
    expect(p1.sources[a.id].variableValues).toEqual([])
    expect(p1.sources[b.id].variableValues).toEqual([])
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, del)
    expect(snapshot(p2)).toEqual(snapshot(before))
    expect(snapshot(await reload(db))).toEqual(snapshot(before))
  })

  it('reads what is typed according to the type', () => {
    expect(parseVariableValue('Integer', ' 42 ')).toBe(42)
    expect(parseVariableValue('Integer', 'cuarenta')).toBeNull()
    expect(parseVariableValue('Float', '3,5')).toBe(3.5)
    expect(parseVariableValue('Boolean', 'Sí')).toBe(true)
    expect(parseVariableValue('Boolean', 'Yes')).toBe(true)
    expect(parseVariableValue('Boolean', 'no')).toBe(false)
    expect(parseVariableValue('Text', '  ')).toBeNull()
    expect(parseVariableValue('Text', ' Rural ')).toBe('Rural')
  })

  it('the imported example project also accepts new variables', async () => {
    const p0 = await imported(join(FIXTURES, 'ejemplo-spec.qdpx'))
    const db = nodeDb()
    await saveProject(db, p0, 'p')
    const v = makeVariable('Zona')
    let p = await run(db, p0, cmdCreateVariable(v))
    p = await run(db, p, cmdSetVariableValue(p, p.sourceOrder[0], v.id, 'Rural'))
    expect(snapshot(await reload(db))).toEqual(snapshot(p))
  })
})

describe('codes added to existing quotes after merging', () => {
  it('a quote can receive the merged code without an error', async () => {
    const { p: p0, db, carga, sobrecarga, q } = await sample()
    const p1 = await run(db, p0, cmdMergeCodes(p0, sobrecarga.id, carga.id))
    expect(cmdAddCoding(p1, {}, q[2], carga.id)).not.toBeNull()
    expect(cmdAddCoding(p1, {}, q[0], carga.id)).toBeNull()
  })
})
