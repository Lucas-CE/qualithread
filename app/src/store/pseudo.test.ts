import { describe, expect, it } from 'vitest'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject, type Project } from '../qdpx/model.ts'
import { transcriptFromSegments } from '../qdpx/transcripts.ts'
import { cmdAddSources, cmdCreateMemo, cmdCreateQuotation, cmdCreateTextQuotation, makeCode, makeTextSource } from './commands.ts'
import { cmdAddTranscript, makeMediaSource } from './media.ts'
import { cmdPseudonymize } from './pseudo.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const TEXT = 'R: La Paula me cubrió los cursos. Sin Paula Soto no habría podido.\nR: En el Liceo Andes nadie pregunta.'
const REPS = [
  { term: 'Paula Soto', by: '[Colega 1]' },
  { term: 'Paula', by: '[Colega 1]' },
  { term: 'Liceo Andes', by: '[Liceo]' },
]

async function setup() {
  const db = nodeDb()
  const p0 = newProject('Seudónimos')
  await saveProject(db, p0, 's')
  const s = makeTextSource({}, 'Entrevista — Paula Soto', TEXT, { declaredPath: 'e.docx', scheme: 'internal', zipEntry: 'sources/e.docx', status: 'ok' })
  let p = await run(db, p0, cmdAddSources([s]))
  const code = makeCode('Apoyo entre colegas')
  const at = (w: string) => TEXT.indexOf(w)
  const q1 = cmdCreateTextQuotation(p, {}, s.id, at('La Paula'), at('los cursos'), [code.id], [code])
  p = await run(db, p, q1)
  const q2 = cmdCreateTextQuotation(p, {}, s.id, at('nadie'), at('nadie') + 'nadie pregunta'.length, [code.id])
  p = await run(db, p, q2)
  const memo = cmdCreateMemo({}, 'Memo sobre Paula', q1.quotationId)
  p = await run(db, p, memo)
  const audio = makeMediaSource({}, 'audio', 'Grupo focal', { declaredPath: 'g.mp3', scheme: 'internal', zipEntry: 'docs/g.mp3', status: 'ok' })
  p = await run(db, p, cmdAddSources([audio]))
  const t = transcriptFromSegments('t1', 'Transcripción', [
    { startMs: 0, endMs: 3000, text: 'Hablé con Paula ayer.' },
    { startMs: 3000, endMs: 6000, text: 'Y en el Liceo Andes, nada.' },
  ])
  p = await run(db, p, cmdAddTranscript(p, audio.id, t))
  const tq = cmdCreateQuotation(p, {}, audio.id, { kind: 'transcript', transcriptId: t.id, start: t.text!.indexOf('nada'), end: t.text!.indexOf('nada') + 4, beginMs: 5000, endMs: 5500 }, 'nada', [code.id])
  p = await run(db, p, tq)
  return { db, p, s, audio, ids: { q1: q1.quotationId, q2: q2.quotationId, tq: tq.quotationId, memo: memo.noteId } }
}
const quoted = (p: Project, id: string) => {
  const q = p.selections[id]
  const a = q.anchor
  const src = p.sources[q.sourceId]
  if (a.kind === 'text') return src.text!.slice(a.start, a.end)
  if (a.kind === 'transcript') return src.transcripts.find((t) => t.id === a.transcriptId)!.text!.slice(a.start, a.end)
  return ''
}

describe('pseudonymize the project', () => {
  it('replaces in texts, transcripts, names and memos; the quotes stay in place (and undo)', async () => {
    const { db, p, s, audio, ids } = await setup()
    const before = snapshot(p)
    const cmd = cmdPseudonymize(p, REPS)!
    expect(cmd.inTexts).toBe(5)
    expect(cmd.sources).toBe(2)
    expect(cmd.originals).toEqual(['Grupo focal'])
    const p1 = await run(db, p, cmd)
    expect(p1.sources[s.id].text).toBe('R: La [Colega 1] me cubrió los cursos. Sin [Colega 1] no habría podido.\nR: En el [Liceo] nadie pregunta.')
    expect(p1.sources[s.id].name).toBe('Entrevista — [Colega 1]')
    expect(p1.sources[s.id].richFile).toBeUndefined()
    expect(quoted(p1, ids.q1)).toBe('La [Colega 1] me cubrió ')
    expect(p1.selections[ids.q1].name).toBe('La [Colega 1] me cubrió')
    expect(quoted(p1, ids.q2)).toBe('nadie pregunta')
    expect(quoted(p1, ids.tq)).toBe('nada')
    expect(p1.sources[audio.id].transcripts[0].text).toBe('Hablé con [Colega 1] ayer.\n\nY en el [Liceo], nada.')
    expect(p1.notes[ids.memo].name).toBe('Memo sobre [Colega 1]')
    expect(JSON.stringify(p1)).not.toMatch(/Paula|Andes/)
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(before)
    expect(snapshot((await loadProject(db)).project)).toEqual(before)
  })

  it('without names to replace there is no command; the exported copy does not carry the names', async () => {
    const { p, ids } = await setup()
    expect(cmdPseudonymize(p, [{ term: 'Inexistente', by: 'x' }])).toBeNull()
    expect(cmdPseudonymize(p, [])).toBeNull()
    const cmd = cmdPseudonymize(p, REPS)!
    const { applyOps } = await import('./ops.ts')
    const copy = applyOps(p, cmd.do)
    const out = await exportQdpx(copy, { has: () => false, read: async () => new Uint8Array() })
    const xml = new TextDecoder().decode(out.bytes)
    expect(out.xml).not.toMatch(/Paula|Andes/)
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(quoted(back, ids.q2)).toBe('nadie pregunta')
    expect(xml.length).toBeGreaterThan(0)
    // the original project did not change
    expect(p.sources[Object.keys(p.sources)[0]].text).toContain('Paula')
  })
})
