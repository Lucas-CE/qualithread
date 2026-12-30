import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { applyOps } from '../store/ops.ts'
import { cmdCreateMemo, cmdCreateTextQuotation, makeCode } from '../store/commands.ts'
import { exportableText, exportQdc, exportQdpx, stableGuid, verifyExport } from './export.ts'
import { importRefiQda } from './import.ts'
import type { ImportResult, Project } from './model.ts'
import { hasXsdValidator, validateXsd } from '../store/testkit.ts'

const FIXTURES = join(__dirname, '../../test-fixtures')
const EXTERNAL = join(__dirname, '../../../fixtures-externos')
const validate = validateXsd

const load = (path: string) => importRefiQda({ fileName: path.split('/').pop()!, data: readFileSync(path) })
const g = stableGuid
const sortBy = <T>(a: T[], k: (x: T) => string) => [...a].sort((x, y) => k(x).localeCompare(k(y)))

/**
 * What must survive exporting and importing again. Text quotes are compared by the TEXT they anchor (positions
 * change if the original had \r\n); ids go through stableGuid.
 */
function semantic(p: Project) {
  const norm = (t: string | undefined) => (t === undefined ? undefined : exportableText(t).text)
  const anchorOf = (id: string) => {
    const q = p.selections[id]
    const s = p.sources[q.sourceId]
    const a = q.anchor
    if (a.kind === 'text') return { kind: 'text', text: norm(s.text?.slice(a.start, a.end)) }
    if (a.kind === 'transcript') {
      const t = s.transcripts.find((x) => x.id === a.transcriptId)
      return { kind: 'transcript', text: norm(t?.text?.slice(a.start, a.end)), beginMs: a.beginMs, endMs: a.endMs }
    }
    if (a.kind === 'pdf' || a.kind === 'picture') return { ...a, x1: Math.round(a.x1), y1: Math.round(a.y1), x2: Math.round(a.x2), y2: Math.round(a.y2) }
    return a
  }
  return {
    name: p.name,
    codes: sortBy(
      Object.values(p.codes).map((c) => ({ id: g(c.id), name: c.name, color: c.color, description: c.description, isCodable: c.isCodable, parentId: c.parentId && g(c.parentId) })),
      (c) => c.id,
    ),
    sources: p.sourceOrder.map((id) => {
      const s = p.sources[id]
      return {
        id: g(s.id),
        kind: s.kind,
        name: s.name,
        description: s.description,
        text: norm(s.text),
        variableValues: s.variableValues.map((v) => ({ ...v, variableId: g(v.variableId) })),
        selections: sortBy(
          s.selectionIds.map((qid) => {
            const q = p.selections[qid]
            return {
              id: g(q.id),
              anchor: anchorOf(qid),
              description: q.description,
              codes: q.codingIds.map((cid) => g(p.codings[cid].codeId)).sort(),
              notes: q.noteIds.map(g).sort(),
            }
          }),
          (q) => q.id,
        ),
        notes: s.noteIds.map(g).sort(),
      }
    }),
    notes: sortBy(
      Object.values(p.notes).map((n) => ({ id: g(n.id), name: n.name, text: norm(n.text), targets: n.targetIds.map(g).sort() })),
      (n) => n.id,
    ),
    projectNotes: p.projectNoteIds.map(g).sort(),
    sets: sortBy(
      Object.values(p.sets).map((s) => ({ id: g(s.id), name: s.name, codes: s.codeIds.map(g).sort(), sources: s.sourceIds.map(g).sort(), notes: s.noteIds.map(g).sort() })),
      (s) => s.id,
    ),
    links: sortBy(
      Object.values(p.links).map((l) => ({ id: g(l.id), name: l.name, direction: l.direction, origin: g(l.originId), target: g(l.targetId) })),
      (l) => l.id,
    ),
    variables: sortBy(Object.values(p.variables).map((v) => ({ ...v, id: g(v.id) })), (v) => v.id),
    cases: sortBy(
      Object.values(p.cases).map((c) => ({ id: g(c.id), name: c.name, sources: c.sourceIds.map(g).sort(), values: c.variableValues.length })),
      (c) => c.id,
    ),
    graphs: Object.values(p.graphs).map((gr) => ({ id: g(gr.id), vertices: gr.vertices.length, edges: gr.edges.length })),
  }
}

async function roundTrip(r: ImportResult) {
  const out = await exportQdpx(r.project, r.archive)
  const back = await importRefiQda({ fileName: out.fileName, data: out.bytes })
  return { out, back }
}

describe('export helpers', () => {
  it('stableGuid: GUIDs stay the same and synthetic ids always give the same valid GUID', () => {
    const real = '0d5f8a1e-1c2b-4a3d-9e8f-001122334455'
    expect(stableGuid(real)).toBe(real)
    const a = stableGuid(`${real}#documento`)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(stableGuid(`${real}#documento`)).toBe(a)
    expect(stableGuid(`${real}#0`)).not.toBe(a)
  })

  it('exportableText: \\r\\n becomes \\n and positions end up in code points', () => {
    const t = exportableText('a\r\nb😀c\rd')
    expect(t.text).toBe('a\nb😀c\nd')
    // UTF-16 indices of the original → code points of the exported text
    expect(t.pos(0)).toBe(0) // a
    expect(t.pos(3)).toBe(2) // b
    expect(t.pos(4)).toBe(3) // 😀 (2 UTF-16 units)
    expect(t.pos(6)).toBe(4) // c
    expect(t.pos(8)).toBe(6) // d
    expect(t.pos(9)).toBe(7) // end
  })
})

const CASES: [string, string][] = [
  ['our own example', join(FIXTURES, 'ejemplo-spec.qdpx')],
  ['PDF and image with regions (our own)', join(FIXTURES, 'regiones.qdpx')],
  ['ATLAS.ti 26 (Mac)', join(EXTERNAL, 'atlas26-mac-imbustai.qdpx')],
  ['NVivo 12 (Windows)', join(EXTERNAL, 'nvivo12-win-oltas.qdpx')],
]

describe.each(CASES)('round trip: %s', (_label, path) => {
  const present = existsSync(path)
  // The real projects are long (2,759 quotes): with the computer busy they go over the default 5 seconds.
  vi.setConfig({ testTimeout: 30_000 })

  it.skipIf(!present || !hasXsdValidator)('the exported project.qde is valid according to the official XSD', async () => {
    const r = await load(path)
    const { xml } = await exportQdpx(r.project, r.archive)
    expect(validate(xml, 'Project.xsd')).toBe('')
  })

  it.skipIf(!present)('importing what was exported gives the same project, with every quote verified', async () => {
    const r = await load(path)
    const { out, back } = await roundTrip(r)
    expect(out.warnings).toEqual([])
    expect(back.project.report.warnings.filter((w) => w.level === 'error')).toEqual([])
    expect(back.project.report.counts).toEqual(r.project.report.counts)
    expect(semantic(back.project)).toEqual(semantic(r.project))
    const check = await verifyExport(r.project, out.bytes)
    expect(check.problems).toEqual([])
    // On the way back, every text quote has a name and matches its text.
    const v = back.project.report.verification
    expect(v.mismatched).toBe(0)
    expect(v.ok).toBe(v.checked)
    for (const s of Object.values(back.project.sources)) {
      if (s.offsetMode) expect(s.offsetMode).toEqual({ newline: 'lf', unit: 'codepoint', end: 'exclusive' })
    }
  })

  it.skipIf(!present)('exporting is stable: exporting what was imported again gives the same XML', async () => {
    const r = await load(path)
    const { out, back } = await roundTrip(r)
    const again = await exportQdpx(back.project, back.archive)
    const strip = (s: string) => s.replace(/ modifiedDateTime="[^"]*"/, '')
    expect(strip(again.xml)).toBe(strip(out.xml))
  })

  it.skipIf(!present || !hasXsdValidator)('the codebook (.qdc) is valid and can be read again', async () => {
    const r = await load(path)
    const { xml } = exportQdc(r.project)
    expect(validate(xml, 'Codebook.xsd')).toBe('')
    const back = await importRefiQda({ fileName: 'x.qdc', data: new TextEncoder().encode(xml) })
    expect(back.project.report.counts.codigos).toBe(Object.keys(r.project.codes).length)
  })
})

describe('what is coded in the app goes out in the export', () => {
  it('new quote with a new code and a linked memo', async () => {
    const r = await load(join(FIXTURES, 'ejemplo-spec.qdpx'))
    let p = r.project
    const docId = p.sourceOrder[0]
    const text = p.sources[docId].text!
    const start = text.indexOf('carga laboral')
    const code = makeCode('Código nuevo', undefined, '#2b8a3e')
    const q = cmdCreateTextQuotation(p, {}, docId, start, start + 'carga laboral'.length, [code.id], [code])
    p = applyOps(p, q.do)
    const memo = cmdCreateMemo({}, 'Memo nuevo', q.quotationId)
    p = applyOps(p, memo.do)
    p = applyOps(p, [{ op: 'putNote', note: { ...p.notes[memo.noteId], text: 'Primera línea\nsegunda <con> & símbolos' } }])

    const out = await exportQdpx(p, r.archive)
    if (hasXsdValidator) expect(validate(out.xml, 'Project.xsd')).toBe('')
    const back = (await importRefiQda({ fileName: out.fileName, data: out.bytes })).project
    const bq = back.selections[q.quotationId]
    expect(bq.anchor.kind === 'text' && back.sources[docId].text!.slice(bq.anchor.start, bq.anchor.end)).toBe('carga laboral')
    expect(bq.codingIds.map((id) => back.codes[back.codings[id].codeId].name)).toEqual(['Código nuevo'])
    expect(back.codes[code.id].color).toBe('#2b8a3e')
    expect(back.notes[memo.noteId].text).toBe('Primera línea\nsegunda <con> & símbolos')
    expect(back.notes[memo.noteId].targetIds).toEqual([q.quotationId])
    expect(semantic(back)).toEqual(semantic(p))
    expect((await verifyExport(p, out.bytes)).ok).toBe(true)
  })

  it('verification detects an exported file that does not match', async () => {
    const r = await load(join(FIXTURES, 'ejemplo-spec.qdpx'))
    const out = await exportQdpx(r.project, r.archive)
    const tampered = applyOps(r.project, [{ op: 'delCode', id: r.project.rootCodeIds[0] }])
    const check = await verifyExport(tampered, out.bytes)
    expect(check.ok).toBe(false)
    expect(check.problems.join(' ')).toContain('codes')
  })

  it('verification compares PDF and image regions by their coordinates', async () => {
    const r = await load(join(FIXTURES, 'regiones.qdpx'))
    const out = await exportQdpx(r.project, r.archive)
    const ok = await verifyExport(r.project, out.bytes)
    expect(ok.ok).toBe(true)
    expect(ok.regionQuotes).toBe(9) // 8 PDF regions + 1 image region
    for (const kind of ['pdf', 'picture'] as const) {
      const q = Object.values(r.project.selections).find((x) => x.anchor.kind === kind)!
      const moved = { ...q, anchor: { ...q.anchor, x1: (q.anchor as { x1: number }).x1 + 3 } } as typeof q
      const check = await verifyExport(applyOps(r.project, [{ op: 'putQuotation', q: moved }]), out.bytes)
      expect(check.ok, kind).toBe(false)
      expect(check.problems.join(' ')).toContain('did not end up in the same place')
    }
  })
})
