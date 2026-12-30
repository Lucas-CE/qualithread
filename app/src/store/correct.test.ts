import { describe, expect, it } from 'vitest'
import { exportQdpx } from '../qdpx/export.ts'
import { importRefiQda } from '../qdpx/import.ts'
import { newProject, type Project } from '../qdpx/model.ts'
import { paragraphSegments } from '../qdpx/textEdit.ts'
import { cmdAddSources, cmdCreateTextQuotation, makeCode, makeTextSource } from './commands.ts'
import { cmdEditSourceText } from './correct.ts'
import { loadProject, saveProject } from './persist.ts'
import { nodeDb, run, snapshot, undo } from './testkit.ts'

const TEXT = 'P: ¿Cómo terminaste el semestre?\n\nR: Agotada. Corregí mas de cien pruebas.\n\nP: ¿Y alguien te ayudo?\nR: Mis colegas. Sin ellas, abría colapsado.'

async function setup() {
  const db = nodeDb()
  const p0 = newProject('Corregir')
  await saveProject(db, p0, 'c')
  const s = makeTextSource({}, 'Entrevista 03', TEXT, { declaredPath: 'e03.docx', scheme: 'internal', zipEntry: 'sources/e03.docx', status: 'ok' })
  let p = await run(db, p0, cmdAddSources([s]))
  const code = makeCode('Agotamiento')
  const ids: Record<string, string> = {}
  for (const w of ['cien pruebas', 'abría colapsado', 'Mis colegas']) {
    const start = TEXT.indexOf(w)
    const cmd = cmdCreateTextQuotation(p, {}, s.id, start, start + w.length, w === 'Mis colegas' ? [] : [code.id], w === 'cien pruebas' ? [code] : [])
    p = await run(db, p, cmd)
    ids[w] = cmd.quotationId
  }
  return { db, p, s, ids }
}
const quoted = (p: Project, id: string) => {
  const q = p.selections[id]
  const a = q.anchor
  if (a.kind !== 'text') throw new Error('no es de texto')
  return p.sources[q.sourceId].text!.slice(a.start, a.end)
}

describe('correct the text of a document', () => {
  it('the paragraphs are the lines with text, without the line breaks', () => {
    expect(paragraphSegments('uno\n\n dos  \n\n\ntres').map((s) => [s.start, s.end, s.text])).toEqual([
      [0, 3, 'uno'],
      [5, 9, ' dos'],
      [14, 18, 'tres'],
    ])
    expect(paragraphSegments('')).toEqual([])
  })

  it('corrects typos in several paragraphs and the quotes stay on the same words (and undo)', async () => {
    const { db, p, s, ids } = await setup()
    const before = snapshot(p)
    const bodies = paragraphSegments(TEXT).map((x) => x.text.replace('mas de', 'más de').replace('ayudo', 'ayudó').replace('abría', 'habría'))
    const cmd = cmdEditSourceText(p, s.id, bodies)!
    expect(cmd.label).toBe('Correct the text of Entrevista 03')
    expect(cmd.dropped).toBe(0)
    const p1 = await run(db, p, cmd)
    expect(p1.sources[s.id].text).toBe(TEXT.replace('mas de', 'más de').replace('ayudo', 'ayudó').replace('abría', 'habría'))
    expect(quoted(p1, ids['cien pruebas'])).toBe('cien pruebas')
    expect(quoted(p1, ids['Mis colegas'])).toBe('Mis colegas')
    // the quote covered the corrected word: now it spans the new word and is renamed
    expect(quoted(p1, ids['abría colapsado'])).toBe('habría colapsado')
    expect(p1.selections[ids['abría colapsado']].name).toBe('habría colapsado')
    // the original Word no longer matches: it is not exported (undoing brings it back)
    expect(p1.sources[s.id].richFile).toBeUndefined()
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
    const p2 = await undo(db, p1, cmd)
    expect(snapshot(p2)).toEqual(before)
    expect(p2.sources[s.id].richFile?.zipEntry).toBe('sources/e03.docx')
    expect(snapshot((await loadProject(db)).project)).toEqual(before)
  })

  it('deleting the whole text of a quote removes it with its codings', async () => {
    const { db, p, s, ids } = await setup()
    const bodies = paragraphSegments(TEXT).map((x) => x.text.replace(' mas de cien pruebas', ''))
    const cmd = cmdEditSourceText(p, s.id, bodies)!
    expect(cmd.dropped).toBe(1)
    const p1 = await run(db, p, cmd)
    expect(p1.selections[ids['cien pruebas']]).toBeUndefined()
    expect(Object.values(p1.codings).some((c) => c.selectionId === ids['cien pruebas'])).toBe(false)
    expect(p1.sources[s.id].selectionIds).not.toContain(ids['cien pruebas'])
    expect(snapshot((await loadProject(db)).project)).toEqual(snapshot(p1))
    expect(snapshot(await undo(db, p1, cmd))).toEqual(snapshot(p))
  })

  it('without changes there is no command; the correction travels in the .qdpx', async () => {
    const { db, p, s, ids } = await setup()
    expect(cmdEditSourceText(p, s.id, paragraphSegments(TEXT).map((x) => x.text))).toBeNull()
    const bodies = paragraphSegments(TEXT).map((x) => x.text.replace('P: ¿Cómo', 'Entrevistadora: ¿Cómo'))
    const p1 = await run(db, p, cmdEditSourceText(p, s.id, bodies)!)
    const out = await exportQdpx(p1, { has: () => false, read: async () => new Uint8Array() })
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    expect(back.sources[s.id].text).toBe(p1.sources[s.id].text)
    expect(quoted(back, ids['abría colapsado'])).toBe('abría colapsado')
    expect(back.selections[ids['Mis colegas']].check).toBe('ok')
  })
})
