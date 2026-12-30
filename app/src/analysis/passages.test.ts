import { describe, expect, it } from 'vitest'
import { newProject, type Project } from '../qdpx/model.ts'
import { cmdAddSources, cmdCreateCode, cmdCreateTextQuotation, cmdUpdateQuotation, makeCode, makeTextSource } from '../store/commands.ts'
import { applyOps, type Command } from '../store/ops.ts'
import { onePerPassage } from './passages.ts'
import { codebook, codeIdsOf, codeTable, cooccurrence, filterQuotes } from './query.ts'

const run = (p: Project, cmd: Command | null) => applyOps(p, cmd!.do)

/** As NVivo exports it: the first sentence coded with Fear and Work arrives as two quotes. */
function build() {
  const doc = makeTextSource({}, 'Interview', 'I fear losing my job. My team is fine.')
  const top = makeCode('Topics')
  const fear = makeCode('Fear', top.id)
  const work = makeCode('Work', top.id)
  let p = run(newProject('x'), cmdAddSources([doc]))
  for (const c of [top, fear, work]) p = run(p, cmdCreateCode(c))
  const quote = (start: number, end: number, code: string) => {
    const cmd = cmdCreateTextQuotation(p, {}, doc.id, start, end, [code])
    p = run(p, cmd)
    return cmd.quotationId
  }
  const a = quote(0, 21, fear.id)
  const b = quote(0, 21, work.id)
  const c = quote(22, 38, work.id)
  p = run(p, cmdUpdateQuotation(p, b, { description: 'Key phrase' }))
  return { p, doc, top, fear, work, a, b, c }
}

describe('one quote per passage', () => {
  it('joins the codes and comments of the quotes with the same anchor', () => {
    const { p, a, c, fear, work } = build()
    const v = onePerPassage(p)
    expect(filterQuotes(v, {}).map((q) => q.id)).toEqual([a, c])
    expect(codeIdsOf(v, v.selections[a])).toEqual([fear.id, work.id])
    expect(v.selections[a].description).toBe('Key phrase')
  })

  it('finds quotes with two codes at once and leaves out the excluded ones', () => {
    const { p, a, c, fear, work } = build()
    const v = onePerPassage(p)
    expect(filterQuotes(v, { codeIds: [fear.id, work.id], codeMode: 'all' }).map((q) => q.id)).toEqual([a])
    expect(filterQuotes(v, { codeIds: [work.id], excludeCodeIds: [fear.id] }).map((q) => q.id)).toEqual([c])
  })

  it('counts each passage once in tables, co-occurrence and codebook', () => {
    const { p, top, fear, work } = build()
    const v = onePerPassage(p)
    const row = (id: string) => codeTable(v, { by: 'documento' }, { includeChildren: true }).rows.find((r) => r.code.id === id)!.total
    expect([row(top.id), row(fear.id), row(work.id)]).toEqual([2, 1, 2])
    expect(cooccurrence(v, [fear.id, work.id]).cell(0, 1).n).toBe(1)
    expect(codebook(v).find((r) => r.code.id === work.id)!.quotes).toBe(2)
  })

  it('does not touch the project, and is the same object when nothing repeats', () => {
    const { p, doc, b } = build()
    onePerPassage(p)
    expect(p.selections[b]).toBeDefined()
    expect(p.sources[doc.id].selectionIds).toHaveLength(3)
    const plain = newProject('y')
    expect(onePerPassage(plain)).toBe(plain)
  })
})
