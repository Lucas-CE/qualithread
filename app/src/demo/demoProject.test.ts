import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { Lang } from '../i18n.ts'
import { importRefiQda } from '../qdpx/import.ts'
import type { Project } from '../qdpx/model.ts'
import { hasXsdValidator, validateXsd } from '../store/testkit.ts'
import { DEMO_NAME, DEMO_NAMES, isDemoName } from './demoName.ts'
import { chapterDoc, factText } from '../analysis/chapter.ts'
import { findingsOf, pendingAgainst, questionOf, statusOf, studyOf, subquestionsOf } from '../store/study.ts'
import { buildDemoProject, DEMO_MEDIA, demoQdpx } from './demoProject.ts'

const load = async (f: string) => new Uint8Array(readFileSync(join(import.meta.dirname, '../../public/demo', f)))
const LANGS: Lang[] = ['en', 'es']
const NAMES = { en: 'Teacher wellbeing (example)', es: 'Bienestar docente (ejemplo)' }

describe.each(LANGS)('example project (%s)', (language) => {
  it('has coded interviews, a PDF and a picture with regions, memos, groups and a network', () => {
    const p = buildDemoProject(language)
    const sources = Object.values(p.sources)
    expect(sources.filter((s) => s.kind === 'text').length).toBe(8)
    expect(sources.filter((s) => s.kind === 'pdf').length).toBe(1)
    expect(sources.filter((s) => s.kind === 'picture').length).toBe(1)
    const sels = Object.values(p.selections)
    expect(sels.filter((q) => q.anchor.kind === 'text').length).toBeGreaterThan(40)
    expect(sels.filter((q) => q.anchor.kind === 'pdf').length).toBe(5)
    expect(sels.filter((q) => q.anchor.kind === 'picture').length).toBe(5)
    // Every region is coded, and on both pages of the PDF.
    for (const q of sels) expect(q.codingIds.length).toBeGreaterThan(0)
    expect(new Set(sels.flatMap((q) => (q.anchor.kind === 'pdf' ? [q.anchor.page] : [])))).toEqual(new Set([0, 1]))
    expect(sels.filter((q) => q.anchor.kind === 'picture' && q.description).length).toBe(2)
    expect(Object.values(p.notes).some((n) => n.targetIds.some((t) => p.selections[t]?.anchor.kind === 'pdf'))).toBe(true)
    expect(Object.keys(p.sets).length).toBeGreaterThan(0)
    expect(Object.keys(p.graphs).length).toBe(1)
  })

  it('has the counts that the landing page mentions', () => {
    const p = buildDemoProject(language)
    expect(Object.keys(p.sources).length).toBe(10)
    expect(Object.keys(p.selections).length).toBe(70)
    expect(Object.values(p.codes).filter((c) => c.isCodable).length).toBe(11)
    expect(Object.values(p.graphs)[0].edges.length).toBe(7)
  })

  it('has a study in progress: a question that changed and findings in different states', () => {
    const p = buildDemoProject(language)
    expect(studyOf(p)!.data.versions.length).toBe(2)
    expect(subquestionsOf(p).length).toBe(3)
    const findings = findingsOf(p)
    expect(findings.map(statusOf)).toEqual(['against', 'review', 'unexplained'])
    expect(findings.map((f) => [f.support.length, f.against.length, f.placed.length])).toEqual([[3, 3, 2], [4, 1, 2], [4, 0, 0]])
    expect(pendingAgainst(findings[0]).length).toBe(2)
    expect(factText(p, 'phrases')).toMatch(/^60 /)
    expect(factText(p, 'labels')).toMatch(/^11 /)
    expect(JSON.stringify(chapterDoc(p))).not.toContain('{{')
  })

  it('opens the same way as an imported .qdpx, with the PDF and the picture inside and no error warnings', async () => {
    const bytes = await demoQdpx(load, language)
    if (hasXsdValidator) expect(validateXsd(await (await JSZip.loadAsync(bytes)).file('project.qde')!.async('string'), 'Project.xsd')).toBe('')
    const { project, archive } = await importRefiQda({ fileName: 'example.qdpx', data: bytes })
    expect(project.name).toBe(NAMES[language])
    expect(project.report.warnings.filter((w) => w.level === 'error')).toEqual([])
    expect(project.report.verification.mismatched).toBe(0)
    const built = buildDemoProject(language)
    expect(questionOf(project)).toBe(questionOf(built))
    expect(findingsOf(project).map((f) => [f.claim, f.versions, f.support.length, f.against.length, f.placed.length])).toEqual(findingsOf(built).map((f) => [f.claim, f.versions, f.support.length, f.against.length, f.placed.length]))
    const media = Object.values(project.sources).filter((s) => s.kind === 'pdf' || s.kind === 'picture')
    expect(media.length).toBe(2)
    for (const s of media) {
      expect(s.mediaFile?.status).toBe('ok')
      const original = await load(s.kind === 'pdf' ? DEMO_MEDIA[language].pdf : DEMO_MEDIA[language].picture)
      expect(await archive.read(s.mediaFile!.zipEntry!)).toEqual(original)
    }
    expect(Object.values(project.selections).filter((q) => q.anchor.kind === 'pdf' || q.anchor.kind === 'picture').length).toBe(10)
  })

  it('declares the text that the PDF really has', async () => {
    const doc = await getDocument({ data: await load(DEMO_MEDIA[language].pdf), verbosity: 0 }).promise
    const pages: string[] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent()
      pages.push(items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : '') : '')).join('').replace(/[ \t]+\n/g, '\n').trim())
    }
    expect(pages.length).toBe(2)
    expect(Object.values(buildDemoProject(language).sources).find((s) => s.kind === 'pdf')!.text).toBe(pages.join('\n\n'))
  })
})

/** The project without its words: names become positions, so two languages can be compared. */
function shape(p: Project) {
  const codes = Object.values(p.codes)
  const codeAt = (id: string) => codes.findIndex((c) => c.id === id)
  const sourceAt = (id: string) => p.sourceOrder.indexOf(id)
  const selections = Object.values(p.selections)
  const variables = Object.values(p.variables)
  const sources = p.sourceOrder.map((id) => p.sources[id])
  const valuesOf = (variableId: string) => sources.map((s) => s.variableValues.find((v) => v.variableId === variableId)?.value)
  const relations = [...new Set(Object.values(p.graphs).flatMap((g) => g.edges.map((e) => edgeName(p, e))))]
  return {
    codes: codes.map((c) => ({ color: c.color, isCodable: c.isCodable, parent: c.parentId && codeAt(c.parentId), described: !!c.description })),
    perCode: codes.map((c) => Object.values(p.codings).filter((k) => k.codeId === c.id).length),
    sources: sources.map((s) => ({
      kind: s.kind,
      turns: s.kind === 'text' ? s.text!.split('\n\n').length : undefined,
      // Quotes in reading order, by their place in the list: the same passage is in the same spot.
      quotes: s.selectionIds
        .map((id) => p.selections[id])
        .map((q, i) => ({ i, start: q.anchor.kind === 'text' ? q.anchor.start : i }))
        .sort((a, b) => a.start - b.start)
        .map((q) => q.i),
    })),
    selections: selections.map((q) => ({
      source: sourceAt(q.sourceId),
      codes: q.codingIds.map((id) => codeAt(p.codings[id].codeId)),
      turn: q.anchor.kind === 'text' ? p.sources[q.sourceId].text!.slice(0, q.anchor.start).split('\n\n').length : undefined,
      region: q.anchor.kind === 'text' ? undefined : q.anchor,
      commented: !!q.description,
    })),
    variables: variables.map((v) => {
      const values = valuesOf(v.id)
      return { type: v.type, values: values.map((x) => (x === undefined ? -1 : values.indexOf(x))) }
    }),
    groups: Object.values(p.sets).map((s) => s.sourceIds.map(sourceAt)),
    memos: Object.values(p.notes).map((n) => n.targetIds.map((t) => (p.codes[t] ? `code ${codeAt(t)}` : `quote ${selections.findIndex((q) => q.id === t)}`))),
    networks: Object.values(p.graphs).map((g) => {
      const at = (id: string) => g.vertices.findIndex((v) => v.id === id)
      return {
        nodes: g.vertices.map((v) => ({ code: codeAt(v.representedId!), x: v.x1, y: v.y1 })),
        edges: g.edges.map((e) => [at(e.fromVertexId), relations.indexOf(edgeName(p, e)), at(e.toVertexId)]),
      }
    }),
  }
}
const edgeName = (p: Project, e: Project['graphs'][string]['edges'][number]) => (e.representedId ? p.links[e.representedId]?.name : undefined) ?? e.name

describe('both languages', () => {
  const en = shape(buildDemoProject('en'))
  const es = shape(buildDemoProject('es'))

  it('have the same documents, codes, coding, variables, groups, memos and network', () => {
    expect(en).toEqual(es)
  })
  it('have the same total for each code, and no code without quotes', () => {
    expect(en.perCode).toEqual(es.perCode)
    expect(en.perCode.filter((n) => n > 0).length).toBe(11)
  })
  it('are recognized as the example by name, whatever the interface language', () => {
    expect(DEMO_NAMES).toEqual(NAMES)
    expect(LANGS.map((l) => isDemoName(buildDemoProject(l).name))).toEqual([true, true])
    expect(isDemoName(DEMO_NAME)).toBe(true)
    expect(isDemoName('Bienestar docente')).toBe(false)
  })
})
