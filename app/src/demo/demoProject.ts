// Example project with fictional (but believable) interviews about teacher wellbeing, plus a PDF report and a
// picture of the staff room bulletin board, to show that those can be coded too.
// It lets people try the app without bringing their own data (example project button on the home screen) and
// feeds videos and interface tests (scripts/demo-project.ts saves it as .qdpx).
// What it says is in content.en.ts and content.es.ts; this file builds the same project from either one.
// The PDFs and pictures are original, made for this example; they live in public/demo/ (see DEMO_MEDIA) and the
// English ones are generated from assets/.

import { lang, type Lang } from '../i18n.ts'
import { contentEn } from './content.en.ts'
import { contentEs } from './content.es.ts'
import type { DemoContent } from './content.ts'
import { DEMO_NAMES } from './demoName.ts'
import { newProject, type Project } from '../qdpx/model.ts'
import { exportQdpx } from '../qdpx/export.ts'
import type { Anchor } from '../qdpx/model.ts'
import {
  cmdAddSources,
  cmdCreateCode,
  cmdCreateMemo,
  cmdCreateQuotation,
  cmdCreateSet,
  cmdCreateTextQuotation,
  cmdCreateVariable,
  cmdSetVariableValue,
  cmdUpdateCode,
  cmdUpdateMemo,
  cmdUpdateProject,
  cmdUpdateQuotation,
  makeCode,
  makeSet,
  makeTextSource,
  makeVariable,
  quotationName,
} from '../store/commands.ts'
import { cmdConnect, cmdCreateGraph, cmdMoveVertices } from '../store/network.ts'
import { applyOps, type Command } from '../store/ops.ts'
import { makeMediaSource } from '../store/media.ts'

const CONTENT: Record<Lang, DemoContent> = { en: contentEn, es: contentEs }

/** Files of the example's PDF and picture, in public/demo/ (in the browser: `${BASE_URL}demo/<file>`). */
export const DEMO_MEDIA: Record<Lang, { pdf: string; picture: string }> = {
  en: { pdf: 'staff-climate-report.pdf', picture: 'staff-room-board.jpg' },
  es: { pdf: 'informe-clima-laboral.pdf', picture: 'diario-mural.jpg' },
}

/** One color per category; its codes inherit it. */
const COLORS = ['#e5484d', '#f5a524', '#3e9b4f', '#6e56cf']

type Box = [number, number, number, number]
/** PDF regions, in points from the bottom left of the page: [page, box]. */
const PDF_BOXES: [number, Box][] = [
  [0, [59, 423, 553, 561]],
  [0, [59, 288, 553, 357]],
  [0, [59, 236, 553, 287]],
  [1, [59, 636, 553, 702]],
  [1, [59, 513, 553, 570]],
]
/**
 * Picture regions, in pixels from the top left. Those in the same row start at the same height, so that they are
 * numbered from left to right.
 */
const PICTURE_BOXES: Box[] = [
  [96, 92, 362, 265],
  [377, 92, 621, 250],
  [641, 92, 865, 282],
  [111, 280, 319, 456],
  [576, 280, 862, 438],
]
/** Network nodes placed by hand: the workload chain on top, burnout in the middle, its counterweights on the right. */
const NODES_AT: [number, number][] = [[0, 0], [340, 0], [720, 0], [720, 190], [340, 190], [1080, 190], [720, 380], [1080, 380]]

export function buildDemoProject(language: Lang = lang): Project {
  const content = CONTENT[language]
  let p: Project = newProject(DEMO_NAMES[language])
  const run = (cmd: Command | null) => {
    if (cmd) p = applyOps(p, cmd.do)
  }
  run(cmdUpdateProject(p, { description: content.description }))

  // Codebook.
  const codeIds = new Map<string, string>()
  const code = (name: string) => {
    const id = codeIds.get(name)
    if (!id) throw new Error(`Unknown code: ${name}`)
    return id
  }
  content.codebook.forEach(([category, kids], i) => {
    const c = makeCode(category, undefined, COLORS[i])
    c.isCodable = false
    run(cmdCreateCode(c))
    for (const [name, description] of kids) {
      const k = makeCode(name, c.id, COLORS[i])
      run(cmdCreateCode(k))
      run(cmdUpdateCode(p, k.id, { description }))
      codeIds.set(name, k.id)
    }
  })

  // Interviews, with their variables and quotes.
  const sources = content.interviews.map((iv) => makeTextSource({}, iv.name, iv.text))
  run(cmdAddSources(sources))

  const vars: Record<string, string> = {}
  for (const name of content.variables) {
    const v = makeVariable(name)
    run(cmdCreateVariable(v))
    vars[name] = v.id
  }

  content.interviews.forEach((iv, i) => {
    const s = sources[i]
    for (const [k, value] of Object.entries(iv.vars)) run(cmdSetVariableValue(p, s.id, vars[k], value))
    for (const [snippet, codes] of iv.quotes) {
      const start = iv.text.indexOf(snippet)
      if (start < 0 || iv.text.indexOf(snippet, start + 1) >= 0) throw new Error(`Quote not found (or repeated) in ${iv.name}: ${snippet.slice(0, 50)}`)
      run(cmdCreateTextQuotation(p, {}, s.id, start, start + snippet.length, codes.map(code)))
    }
  })

  for (const [name, variable, value] of content.groups)
    run(cmdCreateSet(makeSet(name, { sourceIds: sources.filter((_, i) => content.interviews[i].vars[variable] === value).map((s) => s.id) })))

  const memo = (name: string, linkTo: string, text: string) => {
    const m = cmdCreateMemo({}, name, linkTo)
    run(m)
    run(cmdUpdateMemo(p, m.noteId, { text }))
  }
  for (const [name, linkTo, text] of content.memos) memo(name, code(linkTo), text)

  // PDF and picture: their quotes are regions, coded with the same codebook.
  const media = (kind: 'pdf' | 'picture', name: string, file: string, text?: string) => {
    const s = makeMediaSource({}, kind, name, { declaredPath: file, scheme: 'internal', zipEntry: file, status: 'ok' }, text)
    run(cmdAddSources([s]))
    return s
  }
  const region = (sourceId: string, anchor: Anchor, name: string, codes: string[], comment?: string) => {
    const q = cmdCreateQuotation(p, {}, sourceId, anchor, name, codes.map(code))
    run(q)
    if (comment) run(cmdUpdateQuotation(p, q.quotationId, { description: comment }))
    return q.quotationId
  }
  const inPdf = (from: string, to: string) => {
    const a = content.pdf.text.indexOf(from)
    const b = content.pdf.text.indexOf(to, a)
    if (a < 0 || b < 0) throw new Error(`Quote not found in the text of the PDF: ${from.slice(0, 50)}`)
    return quotationName(content.pdf.text.slice(a, b + to.length))
  }
  const files = DEMO_MEDIA[language]
  const pdf = media('pdf', content.pdf.name, files.pdf, content.pdf.text)
  const pdfQuotes = content.pdf.regions.map(([label, codes], i) => {
    const [page, [x1, y1, x2, y2]] = PDF_BOXES[i]
    return region(pdf.id, { kind: 'pdf', page, x1, y1, x2, y2 }, 'name' in label ? label.name : inPdf(label.from, label.to), codes)
  })

  const pic = media('picture', content.picture.name, files.picture)
  content.picture.regions.forEach(([name, codes, comment], i) => {
    const [x1, y1, x2, y2] = PICTURE_BOXES[i]
    region(pic.id, { kind: 'picture', x1, y1, x2, y2 }, name, codes, comment)
  })

  // A memo on the PDF: compares what the report says with the interviews.
  const [memoName, memoText] = content.pdf.memo
  memo(memoName, pdfQuotes[3], memoText)

  // Network: a first model of burnout.
  const { name, nodes, links } = content.network
  const g = cmdCreateGraph(p, name, nodes.map(code))
  run(g)
  const vx = (node: string) => p.graphs[g.graphId].vertices.find((v) => v.representedId === code(node))!.id
  for (const [a, rel, b] of links) run(cmdConnect(p, g.graphId, vx(a), vx(b), rel))
  run(cmdMoveVertices(p, g.graphId, nodes.map((node, i) => ({ id: vx(node), x: NODES_AT[i][0], y: NODES_AT[i][1] }))))
  return p
}

/**
 * The example as a .qdpx file, to open it the same way as an imported project.
 * `load` brings the bytes of each file in DEMO_MEDIA (with fetch in the browser, from public/demo/ in Node).
 */
export async function demoQdpx(load: (file: string) => Promise<Uint8Array>, language: Lang = lang): Promise<Uint8Array> {
  const files = new Map<string, Uint8Array>()
  for (const f of Object.values(DEMO_MEDIA[language])) files.set(f, await load(f))
  const out = await exportQdpx(buildDemoProject(language), {
    has: (entry) => files.has(entry),
    read: async (entry) => files.get(entry) ?? new Uint8Array(),
  })
  return out.bytes
}
