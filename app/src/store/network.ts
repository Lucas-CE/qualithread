// Networks: maps of codes, memos, documents and quotes, with arrows between them.
// An arrow between two codes IS the relation between those codes (a Link in the standard), so the relation is
// also shown in the code's details and travels in the .qdpx even if the network is deleted. Between other
// objects the arrow belongs only to the drawing.
// Everything is a command with its inverse, like the rest of the editing (see ops.ts).

import type { Graph, Link, Project } from '../qdpx/model.ts'
import { tr } from '../i18n.ts'
import type { Command, Op } from './ops.ts'

export type Vertex = Graph['vertices'][number]
export type Edge = Graph['edges'][number]

/** Relations offered when connecting two codes (any other can be typed). Existing ones are shown as stored. */
export const RELATIONS = tr(
  ['is associated with', 'causes', 'is part of', 'is a type of', 'contradicts', 'is a property of'],
  ['está asociado con', 'es causa de', 'es parte de', 'es un tipo de', 'contradice', 'es propiedad de'],
)

/** Size saved for each node in the .qdpx (secondX/secondY); the drawing adjusts it to the text. */
export const NODE_W = 180
export const NODE_H = 48
/** Maximum width of a drawn node (long names): so they do not cover each other. */
const MAX_DRAWN_W = 260
const GAP_X = 300
const GAP_Y = 110

const id = () => crypto.randomUUID()

export type Kind = 'code' | 'memo' | 'document' | 'quotation' | 'free'

/** What kind of object a node represents (or "free" if it is a loose label or the object no longer exists). */
export function vertexKind(p: Project, v: Vertex): Kind {
  const r = v.representedId
  if (!r) return 'free'
  if (p.codes[r]) return 'code'
  if (p.notes[r]) return 'memo'
  if (p.sources[r]) return 'document'
  if (p.selections[r]) return 'quotation'
  return 'free'
}

export function vertexLabel(p: Project, v: Vertex): string {
  const r = v.representedId
  if (r) {
    const o = p.codes[r] ?? p.notes[r] ?? p.sources[r] ?? p.selections[r]
    if (o) return o.name
  }
  return v.name ?? tr('(unnamed)', '(sin nombre)')
}

/** Name and direction of an arrow: if it represents a relation between codes, the relation rules. */
export function edgeInfo(p: Project, e: Edge): { name: string; direction: Link['direction']; link?: Link } {
  const link = e.representedId ? p.links[e.representedId] : undefined
  if (link) return { name: link.name ?? '', direction: link.direction, link }
  return { name: e.name ?? '', direction: (e.direction as Link['direction']) || 'Associative' }
}

export function makeGraph(name: string): Graph {
  return { id: id(), name: name.trim() || tr('Untitled network', 'Red sin nombre'), vertices: [], edges: [] }
}

function vertex(representedId: string, x: number, y: number): Vertex {
  return { id: id(), representedId, x1: Math.round(x), y1: Math.round(y), x2: Math.round(x + NODE_W), y2: Math.round(y + NODE_H) }
}

/** The place closest to (x, y) where a new node does not cover another (searches in a spiral). */
export function freeNear(vertices: Vertex[], x: number, y: number): { x: number; y: number } {
  const clash = (cx: number, cy: number) =>
    vertices.some((v) => Math.abs(v.x1 - cx) < MAX_DRAWN_W + 20 && Math.abs(v.y1 - cy) < NODE_H + 24)
  if (!clash(x, y)) return { x, y }
  for (let ring = 1; ring < 40; ring++)
    for (let k = 0; k < 8 * ring; k++) {
      const a = (k / (8 * ring)) * 2 * Math.PI
      const cx = x + Math.cos(a) * ring * (MAX_DRAWN_W / 2 + 20)
      const cy = y + Math.sin(a) * ring * (NODE_H + 24)
      if (!clash(cx, cy)) return { x: cx, y: cy }
    }
  return { x, y }
}

/** Free place for a new node: in a grid to the right of and below what is already there. */
function freeSpot(g: Graph, i: number, perRow = 4): { x: number; y: number } {
  if (!g.vertices.length) return { x: (i % perRow) * GAP_X, y: Math.floor(i / perRow) * GAP_Y }
  const minX = Math.min(...g.vertices.map((v) => v.x1))
  const maxY = Math.max(...g.vertices.map((v) => v.y1))
  return { x: minX + (i % perRow) * GAP_X, y: maxY + GAP_Y + Math.floor(i / perRow) * GAP_Y }
}

/**
 * Adds the given objects to the network (those already there are skipped) and draws the relations that already
 * exist between codes of the network. `at`: where to put the first one (the others around it).
 */
export function withNodes(p: Project, g: Graph, ids: string[], at?: { x: number; y: number }): Graph {
  const present = new Set(g.vertices.map((v) => v.representedId))
  const fresh = ids.filter((r, i) => r && !present.has(r) && ids.indexOf(r) === i)
  if (!fresh.length) return g
  const vertices = [...g.vertices]
  fresh.forEach((r, i) => {
    const pos = at
      ? { x: at.x + (i === 0 ? 0 : Math.cos((i * 2 * Math.PI) / (fresh.length - 1 || 1)) * GAP_X), y: at.y + (i === 0 ? 0 : Math.sin((i * 2 * Math.PI) / (fresh.length - 1 || 1)) * GAP_Y * 1.4) }
      : freeSpot(g, i)
    const free = freeNear(vertices, pos.x, pos.y)
    vertices.push(vertex(r, free.x, free.y))
  })
  return withLinkEdges(p, { ...g, vertices })
}

/** Adds the arrows of the relations between codes that are in the network and not drawn yet. */
function withLinkEdges(p: Project, g: Graph, links: Record<string, Link> = p.links): Graph {
  const vOf = new Map<string, string>()
  for (const v of g.vertices) if (v.representedId) vOf.set(v.representedId, v.id)
  const drawn = new Set(g.edges.map((e) => e.representedId).filter(Boolean))
  const edges = [...g.edges]
  for (const l of Object.values(links)) {
    const from = vOf.get(l.originId)
    const to = vOf.get(l.targetId)
    if (!from || !to || drawn.has(l.id)) continue
    edges.push({ id: id(), representedId: l.id, fromVertexId: from, toVertexId: to })
  }
  return edges.length === g.edges.length ? g : { ...g, edges }
}

function put(label: string, before: Graph, after: Graph): Command {
  return { label, do: [{ op: 'putGraph', g: after }], undo: [{ op: 'putGraph', g: before }] }
}

// ───────────────────────── commands ─────────────────────────

export function cmdCreateGraph(p: Project, name: string, ids: string[] = []): Command & { graphId: string } {
  const g = withNodes(p, makeGraph(name), ids)
  const laid = ids.length > 1 ? autoLayout(p, g) : g
  return { label: tr(`Create network ${laid.name}`, `Crear red ${laid.name}`), do: [{ op: 'putGraph', g: laid }], undo: [{ op: 'delGraph', id: laid.id }], graphId: laid.id }
}

export function cmdRenameGraph(p: Project, graphId: string, name: string): Command | null {
  const g = p.graphs[graphId]
  const n = name.trim()
  if (!g || !n || n === g.name) return null
  return put(tr(`Rename network to ${n}`, `Renombrar red a ${n}`), g, { ...g, name: n })
}

export function cmdDeleteGraph(p: Project, graphId: string): Command | null {
  const g = p.graphs[graphId]
  if (!g) return null
  // The relations between codes stay: they belong to the analysis, not to the drawing.
  return { label: tr(`Delete network ${g.name}`, `Eliminar red ${g.name}`), do: [{ op: 'delGraph', id: g.id }], undo: [{ op: 'putGraph', g }] }
}

export function cmdAddToGraph(p: Project, graphId: string, ids: string[], at?: { x: number; y: number }): Command | null {
  const g = p.graphs[graphId]
  if (!g) return null
  const next = withNodes(p, g, ids, at)
  if (next === g) return null
  const n = next.vertices.length - g.vertices.length
  const one = n === 1 ? vertexLabel(p, next.vertices[next.vertices.length - 1]) : undefined
  const label = one ? tr(`Add ${one} to the network`, `Agregar ${one} a la red`) : tr(`Add ${n} items to the network`, `Agregar ${n} elementos a la red`)
  return put(label, g, next)
}

/** Neighbors of a code: the related ones, its category and its subcodes. */
export function neighbors(p: Project, codeId: string): string[] {
  const code = p.codes[codeId]
  if (!code) return []
  const out: string[] = []
  for (const l of Object.values(p.links)) {
    if (l.originId === codeId) out.push(l.targetId)
    else if (l.targetId === codeId) out.push(l.originId)
  }
  if (code.parentId) out.push(code.parentId)
  out.push(...code.childIds)
  return out.filter((x) => p.codes[x])
}

export function cmdMoveVertices(p: Project, graphId: string, moves: { id: string; x: number; y: number }[]): Command | null {
  const g = p.graphs[graphId]
  if (!g) return null
  const m = new Map(moves.map((x) => [x.id, x]))
  let changed = false
  const vertices = g.vertices.map((v) => {
    const to = m.get(v.id)
    if (!to) return v
    const x = Math.round(to.x)
    const y = Math.round(to.y)
    if (x === v.x1 && y === v.y1) return v
    changed = true
    const w = v.x2 !== undefined ? v.x2 - v.x1 : NODE_W
    const h = v.y2 !== undefined ? v.y2 - v.y1 : NODE_H
    return { ...v, x1: x, y1: y, x2: x + w, y2: y + h }
  })
  if (!changed) return null
  return put(moves.length === 1 ? tr('Move in the network', 'Mover en la red') : tr('Arrange the network', 'Ordenar la red'), g, { ...g, vertices })
}

/** Removes a node from the drawing (the code, memo or document still exists) and its arrows. */
export function cmdRemoveVertex(p: Project, graphId: string, vertexId: string): Command | null {
  const g = p.graphs[graphId]
  const v = g?.vertices.find((x) => x.id === vertexId)
  if (!g || !v) return null
  const label = tr(`Remove ${vertexLabel(p, v)} from the network`, `Quitar ${vertexLabel(p, v)} de la red`)
  return put(label, g, {
    ...g,
    vertices: g.vertices.filter((x) => x.id !== vertexId),
    edges: g.edges.filter((e) => e.fromVertexId !== vertexId && e.toVertexId !== vertexId),
  })
}

/**
 * Connects two nodes. If both are codes, it creates the relation between them (Link) and the arrow represents it;
 * if not, the arrow belongs only to the drawing.
 */
export function cmdConnect(
  p: Project,
  graphId: string,
  fromVertexId: string,
  toVertexId: string,
  name: string,
  direction: Link['direction'] = 'OneWay',
): Command | null {
  const g = p.graphs[graphId]
  const from = g?.vertices.find((v) => v.id === fromVertexId)
  const to = g?.vertices.find((v) => v.id === toVertexId)
  if (!g || !from || !to || from.id === to.id) return null
  const rel = name.trim() || RELATIONS[0]
  const [a, b] = [vertexLabel(p, from), vertexLabel(p, to)]
  const label = tr(`Relate ${a} ${rel} ${b}`, `Relacionar ${a} ${rel} ${b}`)
  if (vertexKind(p, from) === 'code' && vertexKind(p, to) === 'code') {
    const link: Link = { id: id(), name: rel, direction, originId: from.representedId!, targetId: to.representedId!, noteIds: [] }
    const next: Graph = { ...g, edges: [...g.edges, { id: id(), representedId: link.id, fromVertexId, toVertexId }] }
    return {
      label,
      do: [{ op: 'putLink', l: link }, { op: 'putGraph', g: next }],
      undo: [{ op: 'putGraph', g }, { op: 'delLink', id: link.id }],
    }
  }
  return put(label, g, { ...g, edges: [...g.edges, { id: id(), name: rel, direction, fromVertexId, toVertexId }] })
}

/** Changes the name or the direction of an arrow (and of the relation between codes it represents). */
export function cmdUpdateEdge(p: Project, graphId: string, edgeId: string, patch: { name?: string; direction?: Link['direction']; reverse?: boolean }): Command | null {
  const g = p.graphs[graphId]
  const e = g?.edges.find((x) => x.id === edgeId)
  if (!g || !e) return null
  const cur = edgeInfo(p, e)
  const name = patch.name !== undefined ? patch.name.trim() || cur.name : cur.name
  const direction = patch.direction ?? cur.direction
  const reverse = !!patch.reverse
  if (name === cur.name && direction === cur.direction && !reverse) return null
  const label = reverse
    ? tr(`Reverse the relation “${name}”`, `Invertir la relación «${name}»`)
    : name !== cur.name
      ? tr(`Rename relation “${cur.name}” to “${name}”`, `Renombrar relación «${cur.name}» a «${name}»`)
      : tr(`Change the direction of “${name}”`, `Cambiar el sentido de «${name}»`)
  const flip = (x: Edge): Edge => (reverse ? { ...x, fromVertexId: x.toVertexId, toVertexId: x.fromVertexId } : x)
  if (cur.link) {
    const l = cur.link
    const nl: Link = { ...l, name, direction, ...(reverse ? { originId: l.targetId, targetId: l.originId } : {}) }
    const doOps: Op[] = [{ op: 'putLink', l: nl }]
    const undo: Op[] = [{ op: 'putLink', l }]
    // All the networks that draw this relation turn around together.
    if (reverse)
      for (const other of Object.values(p.graphs)) {
        if (!other.edges.some((x) => x.representedId === l.id)) continue
        doOps.push({ op: 'putGraph', g: { ...other, edges: other.edges.map((x) => (x.representedId === l.id ? flip(x) : x)) } })
        undo.push({ op: 'putGraph', g: other })
      }
    return { label, do: doOps, undo }
  }
  return put(label, g, { ...g, edges: g.edges.map((x) => (x.id === edgeId ? flip({ ...x, name, direction }) : x)) })
}

/**
 * Deletes an arrow. If it represents a relation between codes, the relation is deleted too (in all the networks
 * that draw it): in this program the arrow and the relation are the same thing.
 */
export function cmdDeleteEdge(p: Project, graphId: string, edgeId: string): Command | null {
  const g = p.graphs[graphId]
  const e = g?.edges.find((x) => x.id === edgeId)
  if (!g || !e) return null
  const info = edgeInfo(p, e)
  if (!info.link) {
    const label = tr(`Delete the arrow ${info.name}`, `Borrar la flecha ${info.name}`).trim()
    return put(label, g, { ...g, edges: g.edges.filter((x) => x.id !== edgeId) })
  }
  const doOps: Op[] = []
  const undo: Op[] = [{ op: 'putLink', l: info.link }]
  pushGraphCleanup(p, new Set([info.link.id]), new Map(), doOps, undo)
  doOps.push({ op: 'delLink', id: info.link.id })
  const a = p.codes[info.link.originId]?.name ?? '?'
  const b = p.codes[info.link.targetId]?.name ?? '?'
  return { label: tr(`Delete the relation ${a} ${info.name} ${b}`, `Borrar la relación ${a} ${info.name} ${b}`), do: doOps, undo }
}

/**
 * Keeps the networks up to date when something is deleted or merged. `removed`: ids of objects or relations that
 * disappear (their nodes and arrows are removed). `replace`: merged code → target code (the node comes to
 * represent the target; if the target was already in that network, the arrows move to its node).
 * `links`: the relations as they are after the change; with a replacement, those that already existed with the
 * target are drawn. Adds the operations to `doOps` and their inverses to `undo`.
 */
export function pushGraphCleanup(p: Project, removed: Set<string>, replace: Map<string, string>, doOps: Op[], undo: Op[], links?: Record<string, Link>) {
  for (const g of Object.values(p.graphs)) {
    const touches =
      g.vertices.some((v) => v.representedId && (removed.has(v.representedId) || replace.has(v.representedId))) ||
      g.edges.some((e) => e.representedId && removed.has(e.representedId))
    if (!touches) continue
    const vOf = new Map<string, string>()
    for (const v of g.vertices) if (v.representedId) vOf.set(v.representedId, v.id)
    const redirect = new Map<string, string>() // removed node → node that absorbs it
    const dropped = new Set<string>()
    const vertices: Vertex[] = []
    for (const v of g.vertices) {
      const r = v.representedId
      if (r && removed.has(r)) {
        dropped.add(v.id)
        continue
      }
      const to = r ? replace.get(r) : undefined
      if (to) {
        const existing = vOf.get(to)
        if (existing && existing !== v.id) {
          redirect.set(v.id, existing)
          continue
        }
        vertices.push({ ...v, representedId: to })
        vOf.set(to, v.id)
        continue
      }
      vertices.push(v)
    }
    const seen = new Set<string>()
    const edges: Edge[] = []
    for (const e of g.edges) {
      if (e.representedId && removed.has(e.representedId)) continue
      const from = redirect.get(e.fromVertexId) ?? e.fromVertexId
      const to = redirect.get(e.toVertexId) ?? e.toVertexId
      if (dropped.has(from) || dropped.has(to) || from === to) continue
      const key = e.representedId ?? `${from}>${to}>${e.name ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push(from === e.fromVertexId && to === e.toVertexId ? e : { ...e, fromVertexId: from, toVertexId: to })
    }
    const cleaned = { ...g, vertices, edges }
    doOps.push({ op: 'putGraph', g: replace.size && links ? withLinkEdges(p, cleaned, links) : cleaned })
    undo.push({ op: 'putGraph', g })
  }
}

// ───────────────────────── arrange automatically ─────────────────────────

/**
 * Arranges the network (Fruchterman–Reingold, deterministic): all nodes repel each other and connected ones
 * attract until they are at a fixed distance. It is computed in a "square" space and then stretched sideways
 * (nodes are wider than they are tall); at the end the ones still touching are separated and snapped to a
 * grid. Returns the network with the new positions.
 */
export function autoLayout(_p: Project, g: Graph, iterations = 400): Graph {
  const n = g.vertices.length
  if (n < 2) return g
  const idx = new Map(g.vertices.map((v, i) => [v.id, i]))
  const springs = g.edges
    .map((e) => [idx.get(e.fromVertexId), idx.get(e.toVertexId)])
    .filter((s): s is [number, number] => s[0] !== undefined && s[1] !== undefined && s[0] !== s[1])

  // Connected groups: each one is arranged separately (otherwise loose ones only repel and the network ends up
  // huge). Nodes without relations go in a compact grid.
  const comp = g.vertices.map((_, i) => i)
  const find = (i: number): number => (comp[i] === i ? i : (comp[i] = find(comp[i])))
  for (const [a, b] of springs) comp[find(a)] = find(b)
  const groups = new Map<number, number[]>()
  for (let i = 0; i < n; i++) groups.set(find(i), [...(groups.get(find(i)) ?? []), i])
  const connected = [...groups.values()].filter((m) => m.length > 1).sort((a, b) => b.length - a.length || a[0] - b[0])
  const loose = [...groups.values()].filter((m) => m.length === 1).map((m) => m[0])

  const pts: { x: number; y: number }[] = g.vertices.map(() => ({ x: 0, y: 0 }))
  const GAP = 80
  let x0 = 0
  let bottom = 0
  for (const members of connected) {
    const local = new Map(members.map((v, i) => [v, i]))
    const sub = springs.filter(([a]) => local.has(a)).map(([a, b]) => [local.get(a)!, local.get(b)!] as [number, number])
    const placed = forceLayout(members.length, sub, iterations)
    const w = Math.max(...placed.map((q) => q.x)) + MAX_DRAWN_W
    members.forEach((v, i) => (pts[v] = { x: x0 + placed[i].x, y: placed[i].y }))
    bottom = Math.max(bottom, Math.max(...placed.map((q) => q.y)) + NODE_H)
    x0 += w + GAP
  }
  if (loose.length) {
    const cols = Math.ceil(Math.sqrt(loose.length * 1.5))
    const y0 = connected.length ? bottom + GAP : 0
    loose.forEach((v, i) => (pts[v] = { x: (i % cols) * (MAX_DRAWN_W + 40), y: y0 + Math.floor(i / cols) * (NODE_H + 40) }))
  }

  const snap = (v: number) => Math.round(v / 10) * 10
  return {
    ...g,
    vertices: g.vertices.map((v, i) => {
      const x = snap(pts[i].x)
      const y = snap(pts[i].y)
      const w = v.x2 !== undefined ? v.x2 - v.x1 : NODE_W
      const h = v.y2 !== undefined ? v.y2 - v.y1 : NODE_H
      return { ...v, x1: x, y1: y, x2: x + w, y2: y + h }
    }),
  }
}

/** Fruchterman–Reingold for one connected group; returns positions in pixels with the minimum at (0, 0). */
function forceLayout(n: number, springs: [number, number][], iterations: number): { x: number; y: number }[] {
  const k = 1 // ideal distance between connected nodes
  // Starts in a circle (it does not depend on where they were: same result every time).
  const r0 = Math.max(1, n / (2 * Math.PI))
  const pos = Array.from({ length: n }, (_, i) => ({ x: Math.cos((2 * Math.PI * i) / n) * r0, y: Math.sin((2 * Math.PI * i) / n) * r0 }))
  for (let it = 0; it < iterations; it++) {
    const temp = 0.5 * (1 - it / iterations) + 0.005
    const d = pos.map(() => ({ x: 0, y: 0 }))
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = pos[i].x - pos[j].x
        const dy = pos[i].y - pos[j].y
        const dist = Math.max(Math.hypot(dx, dy), 0.01)
        const f = (k * k) / dist / dist
        d[i].x += dx * f
        d[i].y += dy * f
        d[j].x -= dx * f
        d[j].y -= dy * f
      }
    for (const [a, b] of springs) {
      const dx = pos[a].x - pos[b].x
      const dy = pos[a].y - pos[b].y
      const dist = Math.max(Math.hypot(dx, dy), 0.01)
      const f = dist / k
      d[a].x -= dx * f
      d[a].y -= dy * f
      d[b].x += dx * f
      d[b].y += dy * f
    }
    for (let i = 0; i < n; i++) {
      // Gentle gravity: keeps the group together.
      d[i].x -= pos[i].x * 0.05
      d[i].y -= pos[i].y * 0.05
      const len = Math.max(Math.hypot(d[i].x, d[i].y), 1e-9)
      const step = Math.min(len, temp)
      pos[i].x += (d[i].x / len) * step
      pos[i].y += (d[i].y / len) * step
    }
  }
  // To screen: wider than tall, like the nodes.
  const pts = pos.map((q) => ({ x: q.x * (MAX_DRAWN_W + 60), y: q.y * (NODE_H * 3) }))
  // Separate the ones still touching (they are pushed vertically, which uses the least space).
  const W = MAX_DRAWN_W + 20
  const H = NODE_H + 24
  for (let pass = 0; pass < 50; pass++) {
    let moved = false
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        const dx = pts[j].x - pts[i].x
        const dy = pts[j].y - pts[i].y
        if (Math.abs(dx) >= W || Math.abs(dy) >= H) continue
        const push = (H - Math.abs(dy)) / 2 + 1
        const sign = dy > 0 || (dy === 0 && j > i) ? 1 : -1
        pts[i].y -= push * sign
        pts[j].y += push * sign
        moved = true
      }
    if (!moved) break
  }
  const minX = Math.min(...pts.map((q) => q.x))
  const minY = Math.min(...pts.map((q) => q.y))
  return pts.map((q) => ({ x: q.x - minX, y: q.y - minY }))
}

export function cmdAutoLayout(p: Project, graphId: string): Command | null {
  const g = p.graphs[graphId]
  if (!g || g.vertices.length < 2) return null
  const next = autoLayout(p, g)
  return cmdMoveVertices(p, graphId, next.vertices.map((v) => ({ id: v.id, x: v.x1, y: v.y1 })))
}
