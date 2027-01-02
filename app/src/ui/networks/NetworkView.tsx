// Network: canvas to arrange codes, memos, documents and quotes and draw relations between them.
// Dragging a node moves it; dragging from its ● dot to another node relates them; double click opens it.
// Drag the background to pan; the wheel (or two fingers) pans and ⌘/Ctrl + wheel (or pinching) zooms.

import { plainNotes } from '../../store/study.ts'
import { Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { tr } from '../../i18n.ts'
import type { Project, Selection } from '../../qdpx/model.ts'
import { reportFileName } from '../../analysis/reports.ts'
import {
  cmdAddToGraph,
  cmdAutoLayout,
  cmdConnect,
  cmdDeleteEdge,
  cmdDeleteGraph,
  cmdMoveVertices,
  cmdRemoveVertex,
  cmdRenameGraph,
  edgeInfo,
  vertexKind,
  vertexLabel,
  type Kind,
} from '../../store/network.ts'
import { download } from '../download.ts'
import { CodePicker, ConfirmDelete, DraftInput, type Edit } from '../edit.tsx'
import { codeColor, plural } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { bounds, edgeEnds, fit, NODE_H, nodeText, nodeWidth, zoomAt, type Box } from './geometry.ts'
import { pngBytes, svgMarkup } from './imageExport.ts'
import { useResolvedTheme } from '../theme.ts'
import { DOC_COLOR, MEMO_COLOR, NET_COLORS, OTHER_COLOR, toLight } from './colors.ts'
import { NetworkPanel, RelationAsk } from './NetworkPanel.tsx'
import { isMac } from '../keys.ts'

type View = { k: number; tx: number; ty: number }
export type NetSel = { kind: 'node'; id: string } | { kind: 'edge'; id: string } | null

type Drag =
  | { kind: 'node'; id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean }
  | { kind: 'pan'; sx: number; sy: number; tx: number; ty: number }
  | { kind: 'link'; from: string }

export interface NodeInfo {
  id: string
  representedId?: string
  kind: Kind
  label: string
  meta: string
  color: string
  box: Box
}

const KIND_META: Record<Kind, string> = { code: tr('Code', 'Código'), memo: 'Memo', document: tr('Document', 'Documento'), quotation: tr('Quote', 'Cita'), free: '' }
const FONT = "'Geist Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

export function NetworkView({ p, graphId, byCode, go, edit }: { p: Project; graphId: string; byCode: Map<string, Selection[]>; go: Go; edit: Edit }) {
  const g = p.graphs[graphId]
  const wrap = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [view, setView] = useState<View | null>(null)
  const [sel, setSel] = useState<NetSel>(null)
  const [live, setLive] = useState<{ id: string; x: number; y: number } | null>(null)
  const [pointer, setPointer] = useState<{ x: number; y: number } | null>(null)
  const [ask, setAsk] = useState<{ from: string; to: string; x: number; y: number } | null>(null)
  const [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState<string | null>(null)
  const [panning, setPanning] = useState(false)
  const drag = useRef<Drag | null>(null)
  const C = NET_COLORS[useResolvedTheme()]
  const FILL: Record<Kind, string> = { code: C.node, memo: C.memo, document: C.doc, quotation: C.quote, free: C.node }

  const nodes: NodeInfo[] = useMemo(
    () =>
      g.vertices.map((v) => {
        const kind = vertexKind(p, v)
        const label = vertexLabel(p, v)
        const r = v.representedId
        let meta = KIND_META[kind]
        if (kind === 'code' && r) meta = plural(byCode.get(r)?.length ?? 0, tr('quote', 'cita'))
        if (kind === 'quotation' && r) meta = `${KIND_META.quotation} · ${p.sources[p.selections[r].sourceId]?.name ?? ''}`
        const color = kind === 'code' && r ? codeColor(p.codes[r]) : kind === 'memo' ? MEMO_COLOR : kind === 'document' ? DOC_COLOR : OTHER_COLOR
        const at = live?.id === v.id ? live : { x: v.x1, y: v.y1 }
        return { id: v.id, representedId: r, kind, label, meta, color, box: { x: at.x, y: at.y, w: nodeWidth(label, meta), h: NODE_H } }
      }),
    [g.vertices, p, byCode, live],
  )
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const content = useMemo(() => bounds(nodes.map((n) => n.box)), [nodes])

  // Fit in view on open.
  useLayoutEffect(() => {
    if (view || !wrap.current) return
    const { clientWidth: w, clientHeight: h } = wrap.current
    setView(nodes.length ? fit(content, w, h) : { k: 1, tx: w / 2 - 90, ty: h / 3 })
  }, [view, nodes.length, content])

  const v = view ?? { k: 1, tx: 0, ty: 0 }
  const toWorld = (clientX: number, clientY: number) => {
    const r = wrap.current!.getBoundingClientRect()
    return { x: (clientX - r.left - v.tx) / v.k, y: (clientY - r.top - v.ty) / v.k }
  }
  const viewCenter = () => {
    const el = wrap.current
    if (!el) return { x: 0, y: 0 }
    return { x: (el.clientWidth / 2 - v.tx) / v.k - 90, y: (el.clientHeight / 2 - v.ty) / v.k - NODE_H / 2 }
  }
  const nodeAt = (x: number, y: number) => [...nodes].reverse().find((n) => x >= n.box.x && x <= n.box.x + n.box.w && y >= n.box.y && y <= n.box.y + n.box.h)

  // Wheel: pan; with ⌘/Ctrl (or pinching on the trackpad): zoom. It needs a non-passive listener.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setView((cur) => {
        if (!cur) return cur
        if (e.ctrlKey || e.metaKey) {
          const r = el.getBoundingClientRect()
          return zoomAt(cur, Math.exp(-e.deltaY * 0.01), { x: e.clientX - r.left, y: e.clientY - r.top })
        }
        return { ...cur, tx: cur.tx - e.deltaX, ty: cur.ty - e.deltaY }
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // Keyboard: Delete/Backspace removes the selection; Escape clears it.
  const removeSelected = () => {
    if (!sel) return
    edit.run(sel.kind === 'node' ? cmdRemoveVertex(p, graphId, sel.id) : cmdDeleteEdge(p, graphId, sel.id))
    setSel(null)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      if (e.key === 'Escape') {
        setSel(null)
        setAsk(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault()
        removeSelected()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    setAsk(null)
    const t = e.target as Element
    const handle = t.closest('[data-handle]')
    const nodeEl = t.closest('[data-node]')
    const edgeEl = t.closest('[data-edge]')
    svgRef.current?.setPointerCapture(e.pointerId)
    if (handle) {
      const from = handle.getAttribute('data-handle')!
      drag.current = { kind: 'link', from }
      setLinking(from)
      setPointer(toWorld(e.clientX, e.clientY))
      setSel({ kind: 'node', id: from })
    } else if (nodeEl) {
      const id = nodeEl.getAttribute('data-node')!
      const n = byId.get(id)!
      drag.current = { kind: 'node', id, sx: e.clientX, sy: e.clientY, ox: n.box.x, oy: n.box.y, moved: false }
      setSel({ kind: 'node', id })
    } else if (edgeEl) {
      setSel({ kind: 'edge', id: edgeEl.getAttribute('data-edge')! })
    } else {
      drag.current = { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: v.tx, ty: v.ty }
      setPanning(true)
      setSel(null)
    }
  }
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    if (d.kind === 'node') {
      const dx = (e.clientX - d.sx) / v.k
      const dy = (e.clientY - d.sy) / v.k
      if (!d.moved && Math.abs(dx) + Math.abs(dy) < 3) return
      d.moved = true
      setLive({ id: d.id, x: Math.round(d.ox + dx), y: Math.round(d.oy + dy) })
    } else if (d.kind === 'pan') {
      setView({ k: v.k, tx: d.tx + e.clientX - d.sx, ty: d.ty + e.clientY - d.sy })
    } else setPointer(toWorld(e.clientX, e.clientY))
  }
  const onPointerUp = (e: RPointerEvent<SVGSVGElement>) => {
    const d = drag.current
    drag.current = null
    setPanning(false)
    setLinking(null)
    if (!d) return
    if (d.kind === 'node' && d.moved && live) {
      edit.run(cmdMoveVertices(p, graphId, [{ id: d.id, x: live.x, y: live.y }]))
      setLive(null)
    } else if (d.kind === 'link') {
      const w = toWorld(e.clientX, e.clientY)
      const target = nodeAt(w.x, w.y)
      setPointer(null)
      if (target && target.id !== d.from) {
        const r = wrap.current!.getBoundingClientRect()
        setAsk({ from: d.from, to: target.id, x: e.clientX - r.left, y: e.clientY - r.top })
      }
    }
  }

  const open = (n: NodeInfo) => {
    const r = n.representedId
    if (!r) return
    if (n.kind === 'code') go({ tab: 'codigos', codeId: r })
    else if (n.kind === 'memo') go({ tab: 'memos', noteId: r })
    else if (n.kind === 'document') go({ tab: 'documentos', sourceId: r })
    else if (n.kind === 'quotation') go({ tab: 'documentos', sourceId: p.selections[r].sourceId, selectionId: r })
  }

  const add = (ids: string[]) => {
    const at = viewCenter()
    edit.run(cmdAddToGraph(p, graphId, ids, at))
  }
  const present = new Set(nodes.map((n) => n.representedId))
  const memos = plainNotes(p).filter((n) => !present.has(n.id))
  const docs = p.sourceOrder.map((id) => p.sources[id]).filter((s) => !present.has(s.id))

  const zoom = (f: number) => {
    const el = wrap.current
    if (el && view) setView(zoomAt(view, f, { x: el.clientWidth / 2, y: el.clientHeight / 2 }))
  }
  const reframe = () => {
    const el = wrap.current
    if (el) setView(nodes.length ? fit(content, el.clientWidth, el.clientHeight) : { k: 1, tx: el.clientWidth / 2 - 90, ty: el.clientHeight / 3 })
  }
  const exportImage = async (kind: 'svg' | 'png') => {
    if (!svgRef.current) return
    const markup = svgMarkup(svgRef.current, content, toLight)
    const name = reportFileName(p, tr(/^network\b/i, /^red\b/i).test(g.name) ? g.name : tr(`Network ${g.name}`, `Red ${g.name}`), kind)
    if (kind === 'svg') download(markup, name, 'image/svg+xml')
    else download(await pngBytes(markup, content), name, 'image/png')
  }

  const selNode = sel?.kind === 'node' ? byId.get(sel.id) : undefined
  const selEdge = sel?.kind === 'edge' ? g.edges.find((e) => e.id === sel.id) : undefined
  const linkFrom = linking ? byId.get(linking) : undefined

  return (
    <div className="network">
      <header className="net-bar">
        <span className="kind">{tr('Network', 'Red')}</span>
        <DraftInput className="title-edit" value={g.name} required onCommit={(name) => edit.run(cmdRenameGraph(p, graphId, name))} />
        <div className="net-tools">
          <span className="net-add">
            <button className="ghost small" onClick={() => setAdding((x) => !x)}>
              <Plus size={13} /> {tr('Code', 'Código')}
            </button>
            {adding && (
              <div className="net-picker">
                <CodePicker
                  p={p}
                  codableOnly={false}
                  exclude={[...present].filter((x): x is string => !!x)}
                  placeholder={tr('Find a code to add…', 'Buscar código para agregar…')}
                  onPick={(id) => {
                    add([id])
                    setAdding(false)
                  }}
                  onClose={() => setAdding(false)}
                />
              </div>
            )}
          </span>
          {memos.length > 0 && (
            <select className="ghost-select" value="" aria-label={tr('Add a memo', 'Agregar un memo')} onChange={(e) => e.target.value && add([e.target.value])}>
              <option value="">+ Memo</option>
              {memos.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.name}
                </option>
              ))}
            </select>
          )}
          {docs.length > 0 && (
            <select className="ghost-select" value="" aria-label={tr('Add a document', 'Agregar un documento')} onChange={(e) => e.target.value && add([e.target.value])}>
              <option value="">{tr('+ Document', '+ Documento')}</option>
              {docs.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <span className="sep" />
          <button className="ghost small" onClick={() => {
              edit.run(cmdAutoLayout(p, graphId))
              setView(null) // fit again with the new positions
            }} disabled={nodes.length < 2} title={tr('Arrange automatically (can be undone)', 'Ordenar automáticamente (se puede deshacer)')}>
            {tr('Arrange', 'Ordenar')}
          </button>
          <button className="ghost small icon" onClick={() => zoom(1 / 1.25)} title={tr(`Zoom out (${isMac ? '⌘' : 'Ctrl'} + wheel)`, `Alejar (${isMac ? '⌘' : 'Ctrl'} + rueda)`)}>
            −
          </button>
          <button className="ghost small icon" onClick={() => zoom(1.25)} title={tr(`Zoom in (${isMac ? '⌘' : 'Ctrl'} + wheel)`, `Acercar (${isMac ? '⌘' : 'Ctrl'} + rueda)`)}>
            +
          </button>
          <button className="ghost small" onClick={reframe} title={tr('Fit the whole network in view', 'Encuadrar toda la red')}>
            {tr('Fit', 'Encuadrar')}
          </button>
          <span className="sep" />
          <button className="ghost small" onClick={() => exportImage('png')} disabled={!nodes.length} title={tr('Image to paste into Word or a presentation', 'Imagen para pegar en Word o en una presentación')}>
            {tr('PNG image', 'Imagen PNG')}
          </button>
          <button className="ghost small" onClick={() => exportImage('svg')} disabled={!nodes.length} title={tr('Vector image (sharp at any size)', 'Imagen vectorial (se ve nítida a cualquier tamaño)')}>
            SVG
          </button>
          <ConfirmDelete label={tr('Delete network', 'Eliminar red')} question={tr('Delete this network? The relations between codes are kept.', '¿Eliminar esta red? Las relaciones entre códigos se mantienen.')} onConfirm={() => edit.run(cmdDeleteGraph(p, graphId))} />
        </div>
      </header>

      <div className="net-canvas" ref={wrap}>
        <svg
          ref={svgRef}
          className={panning ? 'panning' : ''}
          width="100%"
          height="100%"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onDoubleClick={(e) => {
            const id = (e.target as Element).closest('[data-node]')?.getAttribute('data-node')
            const n = id ? byId.get(id) : undefined
            if (n) open(n)
          }}
        >
          <defs>
            <marker id="arrow-end" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={C.edge} />
            </marker>
            <marker id="arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={C.sel} />
            </marker>
          </defs>
          <g data-scene="" transform={`translate(${v.tx} ${v.ty}) scale(${v.k})`}>
            {g.edges.map((e) => {
              const a = byId.get(e.fromVertexId)
              const b = byId.get(e.toVertexId)
              if (!a || !b) return null
              const info = edgeInfo(p, e)
              const { x1, y1, x2, y2 } = edgeEnds(a.box, b.box)
              const on = sel?.kind === 'edge' && sel.id === e.id
              const color = on ? C.sel : C.edge
              const marker = on ? 'url(#arrow-sel)' : 'url(#arrow-end)'
              const mx = (x1 + x2) / 2
              const my = (y1 + y2) / 2
              return (
                <g key={e.id} data-edge={e.id} style={{ cursor: 'pointer' }}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="transparent" strokeWidth={14} data-ui="" />
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={color}
                    strokeWidth={on ? 2.2 : 1.4}
                    strokeDasharray={info.link ? undefined : '5 4'}
                    markerEnd={info.direction !== 'Associative' ? marker : undefined}
                    markerStart={info.direction === 'Bidirectional' ? marker : undefined}
                  />
                  {info.name && (
                    <text
                      x={mx}
                      y={my - 5}
                      textAnchor="middle"
                      fontFamily={FONT}
                      fontSize={12}
                      fontStyle="italic"
                      fill={on ? C.sel : C.edge}
                      stroke={C.halo}
                      strokeWidth={4}
                      paintOrder="stroke"
                    >
                      {info.name}
                    </text>
                  )}
                </g>
              )
            })}
            {linkFrom && pointer && (
              <line data-ui="" x1={linkFrom.box.x + linkFrom.box.w} y1={linkFrom.box.y + linkFrom.box.h / 2} x2={pointer.x} y2={pointer.y} stroke={C.sel} strokeWidth={1.6} strokeDasharray="4 3" markerEnd="url(#arrow-sel)" />
            )}
            {nodes.map((n) => {
              const on = sel?.kind === 'node' && sel.id === n.id
              const { x, y, w, h } = n.box
              return (
                <g key={n.id} data-node={n.id} className="net-node" style={{ cursor: 'grab' }}>
                  {on && <rect data-ui="" x={x - 4} y={y - 4} width={w + 8} height={h + 8} rx={11} fill="none" stroke={C.sel} strokeWidth={2} />}
                  <rect x={x} y={y} width={w} height={h} rx={8} fill={FILL[n.kind]} stroke={C.stroke} strokeWidth={1} />
                  <rect x={x} y={y} width={5} height={h} rx={2} fill={n.color} />
                  <text x={x + 14} y={y + 20} fontFamily={FONT} fontSize={13.5} fontWeight={600} fill={C.text}>
                    {n.kind === 'memo' ? '✎ ' : n.kind === 'quotation' ? '“' : ''}
                    {nodeText(n.label)}
                    {n.kind === 'quotation' ? '”' : ''}
                  </text>
                  <text x={x + 14} y={y + 37} fontFamily={FONT} fontSize={11.5} fill={C.sub}>
                    {nodeText(n.meta)}
                  </text>
                  <circle data-ui="" data-handle={n.id} className="handle" cx={x + w} cy={y + h / 2} r={7} fill={C.sel} stroke={C.halo} strokeWidth={2} style={{ cursor: 'crosshair' }}>
                    <title>{tr('Drag to another node to relate them', 'Arrastra hasta otro nodo para relacionarlos')}</title>
                  </circle>
                </g>
              )
            })}
          </g>
        </svg>

        {!nodes.length && (
          <div className="net-empty">
            <p>
              {tr(
                <>
                  <strong>An empty network.</strong> Add codes with “+ Code” (memos and documents too).
                </>,
                <>
                  <strong>Una red vacía.</strong> Agrega códigos con «+ Código» (también memos y documentos).
                </>,
              )}
            </p>
            <p className="muted small">
              {tr(
                <>
                  To relate two codes, drag from the <span className="dot-hint">●</span> dot of one to the other and choose the relation (“causes”, “is part of”…). The
                  relation is shown on the pages of both codes and travels in the .qdpx file.
                </>,
                <>
                  Para relacionar dos códigos, arrastra desde el punto <span className="dot-hint">●</span> de uno hasta el otro y elige la relación («es causa de», «es parte de»…). La
                  relación queda en la ficha de los dos códigos y viaja en el archivo .qdpx.
                </>,
              )}
            </p>
          </div>
        )}
        {nodes.length > 0 && !g.edges.length && !selNode && (
          <div className="net-hint muted small">
            {tr(
              <>
                Drag from the <span className="dot-hint">●</span> dot of a node to another one to relate them · double click opens the code
              </>,
              <>
                Arrastra desde el punto <span className="dot-hint">●</span> de un nodo hasta otro para relacionarlos · doble clic abre el código
              </>,
            )}
          </div>
        )}

        {ask && (
          <RelationAsk
            p={p}
            from={byId.get(ask.from)!}
            to={byId.get(ask.to)!}
            x={ask.x}
            y={ask.y}
            onCancel={() => setAsk(null)}
            onPick={(name) => {
              const cmd = cmdConnect(p, graphId, ask.from, ask.to, name)
              edit.run(cmd)
              setAsk(null)
              const created = cmd?.do.find((o) => o.op === 'putGraph')
              const edge = created?.op === 'putGraph' ? created.g.edges[created.g.edges.length - 1] : undefined
              if (edge) setSel({ kind: 'edge', id: edge.id })
            }}
          />
        )}

        {(selNode || selEdge) && (
          <NetworkPanel
            p={p}
            graphId={graphId}
            node={selNode}
            edge={selEdge}
            nodes={nodes}
            edit={edit}
            onOpen={open}
            onAdd={add}
            onConnect={(from, to) => {
              const el = wrap.current
              setAsk({ from, to, x: (el?.clientWidth ?? 600) - 330, y: 70 })
            }}
            onRemove={removeSelected}
            onClose={() => setSel(null)}
          />
        )}
      </div>
    </div>
  )
}
