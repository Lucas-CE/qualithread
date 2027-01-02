import { describe, expect, it } from 'vitest'
import { newProject } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateQuotation, cmdCreateTextQuotation, cmdCreateVariable, cmdMergeCodes, cmdSetVariableValue, cmdUpdateCode, cmdUpdateRegion, makeCode, makeTextSource, makeVariable } from '../store/commands.ts'
import { cmdUpdateAvSpan, makeMediaSource } from '../store/media.ts'
import { cmdConnect, cmdCreateGraph } from '../store/network.ts'
import { applyOps } from '../store/ops.ts'
import { saveProject } from '../store/persist.ts'
import { readHistory } from '../store/history.ts'
import { nodeDb, run, undo } from '../store/testkit.ts'
import { byDay, filterHistory, historyDoc, historyKind, historySheet, splitUndo } from './history.ts'

describe('analysis log', () => {
  it('records each change with a label that says what happened, and classifies it', async () => {
    const db = nodeDb()
    let p = newProject('Bitácora')
    await saveProject(db, p, 'nuevo')
    const doc = makeTextSource({}, 'Entrevista A', 'La carga laboral es alta.')
    p = await run(db, p, cmdAddSources([doc]))
    const carga = makeCode('Carga')
    const estres = makeCode('Estrés')
    p = await run(db, p, cmdCreateCode(carga))
    p = await run(db, p, cmdCreateCode(estres))
    p = await run(db, p, cmdCreateTextQuotation(p, {}, doc.id, 0, 25, [carga.id]))
    p = await run(db, p, cmdUpdateCode(p, carga.id, { name: 'Carga laboral', description: 'Exceso de tareas.' }))
    expect(cmdUpdateCode(p, carga.id, { name: 'Carga laboral' })).toBeNull()
    const zona = makeVariable('Zona')
    p = await run(db, p, cmdCreateVariable(zona))
    p = await run(db, p, cmdSetVariableValue(p, doc.id, zona.id, 'Rural'))
    const g = cmdCreateGraph(p, 'Mapa', [carga.id, estres.id])
    p = await run(db, p, g)
    const vs = p.graphs[g.graphId].vertices
    const rel = cmdConnect(p, g.graphId, vs[0].id, vs[1].id, 'es causa de')!
    p = await run(db, p, rel)
    p = await undo(db, p, rel)
    p = await run(db, p, cmdMergeCodes(p, estres.id, carga.id))

    const h = await readHistory(db)
    expect(h.map((e) => e.label)).toEqual([
      'Create the project',
      'Add document Entrevista A',
      'Create code Carga',
      'Create code Estrés',
      'Code with Carga',
      'Rename code Carga to Carga laboral · Edit the definition of Carga laboral',
      'Create variable Zona',
      'Set Zona = Rural for Entrevista A',
      'Create network Mapa',
      'Relate Carga laboral es causa de Estrés',
      'Undo: Relate Carga laboral es causa de Estrés',
      'Merge Estrés into Carga laboral (0 quotes moved)',
    ])
    expect(h.every((e, i) => i === 0 || e.seq > h[i - 1].seq)).toBe(true)
    expect(h.map((e) => historyKind(e.label))).toEqual([
      'proyecto',
      'documentos',
      'codigos',
      'codigos',
      'codificacion',
      'codigos',
      'grupos',
      'grupos',
      'relaciones',
      'relaciones',
      'relaciones',
      'codigos',
    ])
    expect(splitUndo(h[10].label)).toEqual({ undo: 'deshacer', base: 'Relate Carga laboral es causa de Estrés' })

    // Only the evolution of the codebook, without what was undone
    expect(filterHistory(h, { kinds: ['codigos'] }).map((e) => e.label)).toHaveLength(4)
    expect(filterHistory(h, { kinds: ['relaciones'], withUndo: false }).map((e) => e.label)).toEqual(['Create network Mapa', 'Relate Carga laboral es causa de Estrés'])
    expect(filterHistory(h, { text: 'estres' })).toHaveLength(4)

    const sheet = historySheet(h)
    expect(sheet.rows[0]).toEqual(['Date', 'Time', 'Type', 'Change', 'Undone/redone'])
    expect(sheet.rows[11]).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), expect.any(String), 'Networks and relations', 'Relate Carga laboral es causa de Estrés', 'undone'])
    const doc2 = historyDoc('Bitácora', h)
    expect(doc2[0]).toEqual({ t: 'title', text: 'Analysis log — Bitácora' })
    expect(doc2.filter((b) => b.t === 'table')).toHaveLength(byDay(h).length)
  })

  it('classifies links between quotes and transcripts', () => {
    expect(historyKind('Vincular citas: «a» contradice «b»')).toBe('relaciones')
    expect(historyKind('Quitar el vínculo «es ejemplo de» entre citas')).toBe('relaciones')
    expect(historyKind('Transcribir con IA en este computador (onnx-community/whisper-small) Entrevista 09')).toBe('documentos')
    expect(historyKind('Quitar la transcripción Transcripción (e09.srt)')).toBe('documentos')
    expect(historyKind('Corregir la transcripción Transcripción (e09.srt)')).toBe('documentos')
    expect(historyKind('Corregir el texto de Entrevista 03')).toBe('documentos')
    expect(historyKind('Seudonimizar 3 nombres (12 en el texto)')).toBe('documentos')
    // The same in English
    expect(historyKind('Link quotes: “a” contradicts “b”')).toBe('relaciones')
    expect(historyKind('Remove the link “is an example of” between quotes')).toBe('relaciones')
    expect(historyKind('Transcribe with AI on this computer (onnx-community/whisper-small) Interview 09')).toBe('documentos')
    expect(historyKind('Remove the transcript Transcript (e09.srt)')).toBe('documentos')
    expect(historyKind('Correct the transcript Transcript (e09.srt)')).toBe('documentos')
    expect(historyKind('Correct the text of Interview 03')).toBe('documentos')
    expect(historyKind('Pseudonymize 3 names (12 in the text)')).toBe('documentos')
  })

  it('classifies the labels of both languages the same way (a project can have some in each)', () => {
    const pairs: [string, string, string][] = [
      ['Codificar «no doy más» con Cansancio', 'Code “I can’t go on” with Tiredness', 'codificacion'],
      ['Quitar Cansancio de «no doy más»', 'Remove Tiredness from “I can’t go on”', 'codificacion'],
      ['Quitar Cansancio de la cita', 'Remove Tiredness from the quote', 'codificacion'],
      ['Autocodificar «estrés» con Estrés (2 citas)', 'Auto-code “stress” with Stress (2 quotes)', 'codificacion'],
      ['Traer el trabajo de Ana desde ana.qdpx (3 codificaciones nuevas)', 'Bring in the work of Ana from ana.qdpx (3 new codings)', 'codificacion'],
      ['Mover Miedo dentro de Emociones', 'Move Fear inside Emotions', 'codigos'],
      ['Mover Miedo al nivel superior', 'Move Fear to the top level', 'codigos'],
      ['Cambiar el color de Miedo', 'Change the color of Fear', 'codigos'],
      ['Cambiar el sentido de «causa»', 'Change the direction of “causes”', 'relaciones'],
      ['Agregar 3 elementos a la red', 'Add 3 items to the network', 'relaciones'],
      ['Quitar Miedo de la red', 'Remove Fear from the network', 'relaciones'],
      ['Ordenar la red', 'Arrange the network', 'relaciones'],
      ['Crear memo Ideas', 'Create memo Ideas', 'memos'],
      ['Agregar 3 documentos', 'Add 3 documents', 'documentos'],
      ['Eliminar cita', 'Delete quote', 'documentos'],
      ['Comentar la cita «a»', 'Comment on the quote “a”', 'documentos'],
      ['Quitar del grupo Rurales', 'Remove from group Rural', 'grupos'],
      ['Asignar Zona = Rural a E1', 'Set Area = Rural for E1', 'grupos'],
      ['Renombrar proyecto a Tesis', 'Rename project to Thesis', 'proyecto'],
      ['Editar descripción del proyecto', 'Edit the project description', 'proyecto'],
      ['Importar el proyecto desde a.qdpx', 'Import the project from a.qdpx', 'proyecto'],
    ]
    for (const [es, en, kind] of pairs) {
      expect(historyKind(es), es).toBe(kind)
      expect(historyKind(en), en).toBe(kind)
      expect(historyKind(`Undo: ${en}`), en).toBe(kind)
    }
    expect(splitUndo('Redo: Create code Fear')).toEqual({ undo: 'rehacer', base: 'Create code Fear' })
    expect(splitUndo('Rehacer: Crear código Miedo')).toEqual({ undo: 'rehacer', base: 'Crear código Miedo' })
  })

  it('adding someone who codes is a change to the project (even if their name looks like something else)', () => {
    expect(historyKind('Agregar codificador Ana')).toBe('proyecto')
    expect(historyKind('Agregar codificador Ana a la red')).toBe('proyecto')
    expect(historyKind('Deshacer: Agregar codificador Ana')).toBe('proyecto')
    expect(historyKind('Add coder Ana to the network')).toBe('proyecto')
    expect(historyKind('Undo: Add coder Ana')).toBe('proyecto')
  })

  it('renaming or removing someone who codes is also of the project', () => {
    expect(historyKind('Renombrar codificador Ana a Ana María')).toBe('proyecto')
    // "Rename code …", "Code …" or "… in the network" must not win because of the person's name.
    expect(historyKind('Renombrar codificador Codificar a Mover en la red')).toBe('proyecto')
    expect(historyKind('Eliminar codificador Ana')).toBe('proyecto')
    expect(historyKind('Eliminar codificador Ana (su trabajo pasa a Beto)')).toBe('proyecto')
    expect(historyKind('Rehacer: Eliminar codificador Ana (su trabajo queda sin autor)')).toBe('proyecto')
    expect(historyKind('Rename coder Code to Move in the network')).toBe('proyecto')
    expect(historyKind('Delete coder Ana')).toBe('proyecto')
    // The neighboring rules stay the same.
    expect(historyKind('Renombrar código Carga a Carga laboral')).toBe('codigos')
    expect(historyKind('Eliminar código Carga')).toBe('codigos')
    expect(historyKind('Rename code Load to Workload')).toBe('codigos')
    expect(historyKind('Delete code Load')).toBe('codigos')
  })

  it('the question, the findings and the chapter have their own group, also in projects of the other language', () => {
    for (const label of ['Research question: Why?', 'New finding: Code is hard', 'Does not fit: Networks', 'Escribir: Cómo hice el análisis', 'Lo sostiene: Crear memo', 'Ordenar el capítulo', 'Undo: Edit finding: x']) expect(historyKind(label), label).toBe('hallazgos')
    expect(historyKind('Remove the mark')).toBe('codificacion')
    expect(historyKind('Crear cita libre')).toBe('codificacion')
  })

  it('classifies coding and adjusting audio or video segments', () => {
    const audio = makeMediaSource({}, 'audio', 'Entrevista 09', { declaredPath: 'e09.mp3', scheme: 'internal', status: 'ok' })
    let p = applyOps(newProject('Tramos'), cmdAddSources([audio])!.do)
    const code = makeCode('Silencio')
    const create = cmdCreateQuotation(p, {}, audio.id, { kind: 'av', beginMs: 65_000, endMs: 72_000 }, 'Tramo 1:05 – 1:12', [code.id], [code])
    expect(create.label).toBe('Code (segment) with Silencio')
    expect(cmdCreateQuotation(p, {}, audio.id, { kind: 'av', beginMs: 0, endMs: 1000 }, 'x', []).label).toBe('Mark a phrase (segment)')
    p = applyOps(p, create.do)
    const adjust = cmdUpdateAvSpan(p, [create.quotationId], 64_000, 72_000)!
    const move = cmdUpdateAvSpan(p, [create.quotationId], 70_000, 77_000)!
    expect(adjust.label).toBe('Adjust segment “Tramo 1:05 – 1:12” to 1:04 – 1:12')
    expect(move.label).toBe('Move segment “Tramo 1:05 – 1:12” to 1:10 – 1:17')
    expect([create.label, adjust.label, move.label, `Undo: ${adjust.label}`].map(historyKind)).toEqual(['codificacion', 'documentos', 'documentos', 'documentos'])
  })

  it('classifies moving and adjusting regions (with the mouse or with a burst of keys: a single change)', () => {
    const img = makeMediaSource({}, 'picture', 'Foto sala', { declaredPath: 'sala.png', scheme: 'internal', status: 'ok' })
    let p = applyOps(newProject('Regiones'), cmdAddSources([img])!.do)
    const a = { kind: 'picture' as const, x1: 10, y1: 10, x2: 60, y2: 40 }
    const create = cmdCreateQuotation(p, {}, img.id, a, 'Región 1', [])
    p = applyOps(p, create.do)
    // Ten arrows to the right and three down are saved as a single "Move region".
    const move = cmdUpdateRegion(p, create.quotationId, { ...a, x1: 20, x2: 70, y1: 13, y2: 43 })!
    const resize = cmdUpdateRegion(p, create.quotationId, { ...a, x2: 61 })!
    expect(move.label).toBe('Move region “Región 1”')
    expect(resize.label).toBe('Adjust region “Región 1”')
    expect([move.label, resize.label, `Undo: ${move.label}`].map(historyKind)).toEqual(['documentos', 'documentos', 'documentos'])
  })

  it('groups by day keeping the order', () => {
    const e = (seq: number, iso: string) => ({ seq, at: new Date(iso), label: `c${seq}` })
    const days = byDay([e(1, '2026-12-19T10:00:00'), e(2, '2026-12-19T18:00:00'), e(3, '2026-12-20T09:00:00')])
    expect(days.map((d) => [d.key, d.entries.length])).toEqual([
      ['2026-12-19', 2],
      ['2026-12-20', 1],
    ])
  })
})
