import { describe, expect, it } from 'vitest'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject } from '../qdpx/model.ts'
import { editableSegments, transcriptFromSegments } from '../qdpx/transcripts.ts'
import { cmdAddSources, cmdCreateQuotation, cmdUpdateQuotation, makeCode } from './commands.ts'
import { avQuoteName, cmdAddTranscript, cmdDeleteTranscript, cmdEditTranscript, cmdRenameTranscript, cmdUpdateAvSpan, makeMediaSource } from './media.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const AUDIO = new Uint8Array([73, 68, 51, 4, 0, 0, 0, 0, 0, 0])

async function setup() {
  const db = nodeDb()
  const p0 = newProject('Medios')
  await saveProject(db, p0, 'm')
  const s = makeMediaSource({}, 'audio', 'Entrevista 09 (audio)', { declaredPath: 'e09.mp3', scheme: 'internal', zipEntry: 'docs/e09.mp3', status: 'ok' })
  const p = await run(db, p0, cmdAddSources([s]))
  const t = transcriptFromSegments('t1', 'Transcripción', [
    { startMs: 0, endMs: 4000, text: 'P: ¿Cómo estás?' },
    { startMs: 4000, endMs: 10_000, text: 'R: Cansada, muy cansada.' },
  ])
  return { db, p, s, t }
}
const reload = async (db: ReturnType<typeof nodeDb>) => (await loadProject(db)).project

describe('audio and video with a transcript', () => {
  it('loading a transcript is saved and undoing also deletes it from the database', async () => {
    const { db, p, s, t } = await setup()
    const add = cmdAddTranscript(p, s.id, t)!
    const p1 = await run(db, p, add)
    expect(p1.sources[s.id].transcripts).toHaveLength(1)
    expect(snapshot(await reload(db))).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, add)
    expect(p2.sources[s.id].transcripts).toEqual([])
    expect(snapshot(await reload(db))).toEqual(snapshot(p2))
  })

  it('code the transcript, rename it and remove it with its quotes (and undo)', async () => {
    const { db, p, s, t } = await setup()
    let q = await run(db, p, cmdAddTranscript(p, s.id, t))
    const start = t.text!.indexOf('Cansada')
    const code = makeCode('Agotamiento')
    const quote = cmdCreateQuotation(q, {}, s.id, { kind: 'transcript', transcriptId: t.id, start, end: start + 'Cansada, muy cansada'.length, beginMs: 5000, endMs: 9000 }, 'Cansada, muy cansada', [code.id], [code])
    q = await run(db, q, quote)
    q = await run(db, q, cmdRenameTranscript(q, s.id, t.id, 'Transcripción revisada'))
    expect(q.sources[s.id].transcripts[0].name).toBe('Transcripción revisada')
    const before = snapshot(q)
    const del = cmdDeleteTranscript(q, s.id, t.id)!
    const q1 = await run(db, q, del)
    expect(q1.sources[s.id].transcripts).toEqual([])
    expect(q1.selections[quote.quotationId]).toBeUndefined()
    expect(snapshot(await reload(db))).toEqual(snapshot(q1))
    const q2 = await undo(db, q1, del)
    expect(snapshot(q2)).toEqual(before)
    expect(snapshot(await reload(db))).toEqual(before)
  })

  it('the audio, the transcript and its quotes travel in the .qdpx', async () => {
    const { db, p, s, t } = await setup()
    let q = await run(db, p, cmdAddTranscript(p, s.id, t))
    const start = t.text!.indexOf('Cansada')
    const quote = cmdCreateQuotation(q, {}, s.id, { kind: 'transcript', transcriptId: t.id, start, end: start + 7, beginMs: 5000, endMs: 6000 }, 'Cansada', [])
    q = await run(db, q, quote)
    const out = await exportQdpx(q, { has: (e) => e === 'docs/e09.mp3', read: async () => AUDIO })
    const back = await importRefiQda({ fileName: out.fileName, data: out.bytes })
    const src = back.project.sources[s.id]
    expect(src.kind).toBe('audio')
    expect(src.mediaFile?.status).toBe('ok')
    expect(await back.archive.read(src.mediaFile!.zipEntry!)).toEqual(AUDIO)
    expect(src.transcripts[0].text).toBe(t.text)
    const a = back.project.selections[quote.quotationId].anchor
    expect(a).toMatchObject({ kind: 'transcript', start, end: start + 7, beginMs: 5000, endMs: 6000 })
  })

  it('only audio and video have transcripts', async () => {
    const { p } = await setup()
    const pdf = makeMediaSource({}, 'pdf', 'Informe', { declaredPath: 'x.pdf', scheme: 'internal', status: 'ok' })
    const t = transcriptFromSegments('t2', 'T', [{ startMs: 0, text: 'hola' }])
    expect(cmdAddTranscript({ ...p, sources: { ...p.sources, [pdf.id]: pdf } }, pdf.id, t)).toBeNull()
  })
})

describe('correct the text of a transcript', () => {
  async function coded() {
    const { db, p, s, t } = await setup()
    let q = await run(db, p, cmdAddTranscript(p, s.id, t))
    const at = (w: string) => t.text!.indexOf(w)
    const muy = cmdCreateQuotation(q, {}, s.id, { kind: 'transcript', transcriptId: t.id, start: at('muy'), end: at('muy') + 'muy cansada'.length, beginMs: 7000, endMs: 9000 }, 'muy cansada', [])
    q = await run(db, q, muy)
    const como = cmdCreateQuotation(q, {}, s.id, { kind: 'transcript', transcriptId: t.id, start: at('Cómo'), end: at('Cómo') + 4, beginMs: 500, endMs: 1500 }, 'Cómo', [])
    q = await run(db, q, como)
    return { db, q, s, t, muy: muy.quotationId, como: como.quotationId }
  }
  const quoted = (p: Awaited<ReturnType<typeof coded>>['q'], id: string) => {
    const a = p.selections[id].anchor
    if (a?.kind !== 'transcript') throw new Error('no es de transcripción')
    const text = Object.values(p.sources).flatMap((s) => s.transcripts).find((x) => x.id === a.transcriptId)!.text!
    return text.slice(a.start, a.end)
  }

  it('the segments are the paragraphs between sync points', async () => {
    const { t } = await setup()
    expect(editableSegments(t).map((x) => [x.text, x.timeMs])).toEqual([
      ['P: ¿Cómo estás?', 0],
      ['R: Cansada, muy cansada.', 4000],
    ])
  })

  it('correcting a segment moves the following quotes and renames those named after their text (and undo)', async () => {
    const { db, q, s, t, muy, como } = await coded()
    const before = snapshot(q)
    const cmd = cmdEditTranscript(q, s.id, t.id, ['Entrevistadora: ¿Cómo estás hoy?', 'R: Cansada, muy cansada.'])!
    expect(cmd.label).toBe('Correct the transcript Transcripción')
    const q1 = await run(db, q, cmd)
    const t1 = q1.sources[s.id].transcripts[0]
    expect(t1.text).toBe('Entrevistadora: ¿Cómo estás hoy?\n\nR: Cansada, muy cansada.')
    expect(quoted(q1, como)).toBe('Cómo')
    expect(quoted(q1, muy)).toBe('muy cansada')
    // the sync point of the second paragraph stays at the start of "R:"
    expect(t1.syncPoints.map((x) => t1.text!.slice(x.position, x.position + 2))).toEqual(['En', 'R:', ''])
    expect(snapshot(await reload(db))).toEqual(snapshot(q1))
    const q2 = await undo(db, q1, cmd)
    expect(snapshot(q2)).toEqual(before)
    expect(snapshot(await reload(db))).toEqual(before)
  })

  it('a quote that covered what was corrected spans the new text; if it is deleted entirely, the quote goes', async () => {
    const { db, q, s, t, muy, como } = await coded()
    const fixed = await run(db, q, cmdEditTranscript(q, s.id, t.id, ['P: ¿Cómo estás?', 'R: Cansada, re cansada.'])!)
    expect(quoted(fixed, muy)).toBe('re cansada')
    expect(fixed.selections[muy].name).toBe('re cansada')
    const cmd = cmdEditTranscript(q, s.id, t.id, ['P: ¿estás?', 'R: Cansada, muy cansada.'])!
    expect(cmd.dropped).toBe(1)
    const gone = await run(db, q, cmd)
    expect(gone.selections[como]).toBeUndefined()
    expect(gone.sources[s.id].selectionIds).not.toContain(como)
    expect(snapshot(await reload(db))).toEqual(snapshot(gone))
    const back = await undo(db, gone, cmd)
    expect(snapshot(back)).toEqual(snapshot(q))
  })

  it('without changes there is no command, and the correction travels in the .qdpx', async () => {
    const { db, q, s, t, muy } = await coded()
    expect(cmdEditTranscript(q, s.id, t.id, editableSegments(t).map((x) => x.text))).toBeNull()
    const q1 = await run(db, q, cmdEditTranscript(q, s.id, t.id, ['P: ¿Cómo estás, Valentina?', 'R: Cansada, muy cansada.'])!)
    const out = await exportQdpx(q1, { has: () => true, read: async () => AUDIO })
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(quoted(back, muy)).toBe('muy cansada')
  })
})

describe('audio and video segments without a transcript', () => {
  it('creating a segment, adjusting it and undoing is saved in the database and travels in the .qdpx', async () => {
    const { db, p, s } = await setup()
    const code = makeCode('Silencio')
    const name = avQuoteName(p.sources[s.id], 65_000, 72_000)
    expect(name).toBe('Segment 1:05 – 1:12')
    const create = cmdCreateQuotation(p, {}, s.id, { kind: 'av', beginMs: 65_000, endMs: 72_000 }, name, [code.id], [code])
    const q1 = await run(db, p, create)
    const id = create.quotationId
    expect(q1.sources[s.id].selectionIds).toContain(id)
    expect(snapshot(await reload(db))).toEqual(snapshot(q1))

    // Adjusting the start renames the quote (it had its automatic name)
    const adjust = cmdUpdateAvSpan(q1, [id], 63_400.6, 72_000)!
    const q2 = await run(db, q1, adjust)
    expect(q2.selections[id].anchor).toEqual({ kind: 'av', beginMs: 63_401, endMs: 72_000 })
    expect(q2.selections[id].name).toBe('Segment 1:03 – 1:12')
    expect(q2.selections[id].codingIds).toEqual(q1.selections[id].codingIds)
    expect(snapshot(await reload(db))).toEqual(snapshot(q2))
    expect(cmdUpdateAvSpan(q2, [id], 63_401, 72_000)).toBeNull()
    expect(cmdUpdateAvSpan(q2, [id], 5000, 5000)).toBeNull()

    const q3 = await undo(db, q2, adjust)
    expect(snapshot(q3)).toEqual(snapshot(q1))
    expect(snapshot(await reload(db))).toEqual(snapshot(q1))

    const q4 = await run(db, q3, adjust)
    const out = await exportQdpx(q4, { has: (e) => e === 'docs/e09.mp3', read: async () => AUDIO })
    const back = await importRefiQda({ fileName: out.fileName, data: out.bytes })
    const sel = back.project.selections[id]
    expect(sel.anchor).toEqual({ kind: 'av', beginMs: 63_401, endMs: 72_000 })
    expect(sel.name).toBe('Segment 1:03 – 1:12')
    expect(sel.codingIds.map((c) => back.project.codes[back.project.codings[c].codeId].name)).toEqual(['Silencio'])
  })

  it('a name given by hand is respected when adjusting; quotes on the same segment move together', async () => {
    const { db, p, s } = await setup()
    const a = cmdCreateQuotation(p, {}, s.id, { kind: 'av', beginMs: 1000, endMs: 3000 }, avQuoteName(p.sources[s.id], 1000, 3000), [])
    let q = await run(db, p, a)
    const b = cmdCreateQuotation(q, {}, s.id, { kind: 'av', beginMs: 1000, endMs: 3000 }, 'Risa nerviosa', [])
    q = await run(db, q, b)
    q = await run(db, q, cmdUpdateQuotation(q, a.quotationId, { name: 'Pausa larga' }))
    const move = cmdUpdateAvSpan(q, [a.quotationId, b.quotationId], 2000, 4000)!
    expect(move.label).toBe('Move segment “Pausa larga” to 0:02 – 0:04')
    q = await run(db, q, move)
    expect([q.selections[a.quotationId], q.selections[b.quotationId]].map((x) => [x.name, x.anchor])).toEqual([
      ['Pausa larga', { kind: 'av', beginMs: 2000, endMs: 4000 }],
      ['Risa nerviosa', { kind: 'av', beginMs: 2000, endMs: 4000 }],
    ])
  })

  it('the automatic name is recognized in both languages', async () => {
    const { db, p, s } = await setup()
    for (const old of ['Tramo 0:01 – 0:03', 'Segment 0:01 – 0:03']) {
      const c = cmdCreateQuotation(p, {}, s.id, { kind: 'av', beginMs: 1000, endMs: 3000 }, old, [])
      const q = await run(db, p, c)
      const moved = await run(db, q, cmdUpdateAvSpan(q, [c.quotationId], 2000, 4000))
      expect(moved.selections[c.quotationId].name).toBe('Segment 0:02 – 0:04')
    }
  })

  it('if there is a transcript, the segment is named after what is said during that time', async () => {
    const { db, p, s, t } = await setup()
    const q = await run(db, p, cmdAddTranscript(p, s.id, t))
    expect(avQuoteName(q.sources[s.id], 4000, 10_000)).toBe('R: Cansada, muy cansada.')
    expect(avQuoteName(q.sources[s.id], 20_000, 25_000)).toBe('Segment 0:20 – 0:25')
  })

  it('in video too', async () => {
    const db = nodeDb()
    const p0 = newProject('Video')
    await saveProject(db, p0, 'v')
    const v = makeMediaSource({}, 'video', 'Grupo focal', { declaredPath: 'gf.mp4', scheme: 'internal', zipEntry: 'docs/gf.mp4', status: 'ok' })
    let p = await run(db, p0, cmdAddSources([v]))
    const c = cmdCreateQuotation(p, {}, v.id, { kind: 'av', beginMs: 3_600_000, endMs: 3_605_000 }, avQuoteName(v, 3_600_000, 3_605_000), [])
    p = await run(db, p, c)
    expect(p.selections[c.quotationId].name).toBe('Segment 1:00:00 – 1:00:05')
    const out = await exportQdpx(p, { has: (e) => e === 'docs/gf.mp4', read: async () => AUDIO })
    const back = await importRefiQda({ fileName: out.fileName, data: out.bytes })
    expect(back.project.sources[v.id].kind).toBe('video')
    expect(back.project.selections[c.quotationId].anchor).toEqual({ kind: 'av', beginMs: 3_600_000, endMs: 3_605_000 })
  })
})
