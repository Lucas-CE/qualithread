// Panel for what is selected in a network (a node or an arrow) and the box to name a new relation.

import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { tr } from '../../i18n.ts'
import type { Link, Project } from '../../qdpx/model.ts'
import { cmdUpdateEdge, edgeInfo, neighbors, RELATIONS, type Edge } from '../../store/network.ts'
import { DraftInput, type Edit } from '../edit.tsx'
import type { NodeInfo } from './NetworkView.tsx'

/** Relations on offer: the ones in the project first (most used), then the standard ones. */
function relationNames(p: Project): string[] {
  const count = new Map<string, number>()
  for (const l of Object.values(p.links)) if (l.name) count.set(l.name, (count.get(l.name) ?? 0) + 1)
  const used = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n)
  return [...new Set([...used, ...RELATIONS])]
}

const DIRECTIONS: { id: Link['direction']; label: string; title: string }[] = [
  { id: 'OneWay', label: '→', title: tr('One way', 'En un sentido') },
  { id: 'Bidirectional', label: '↔', title: tr('Both ways', 'En los dos sentidos') },
  { id: 'Associative', label: '—', title: tr('No direction (association)', 'Sin sentido (asociación)') },
]

export function RelationAsk({
  p,
  from,
  to,
  x,
  y,
  onPick,
  onCancel,
}: {
  p: Project
  from: NodeInfo
  to: NodeInfo
  x: number
  y: number
  onPick: (name: string) => void
  onCancel: () => void
}) {
  const [name, setName] = useState('')
  const names = useMemo(() => relationNames(p), [p])
  const both = from.kind === 'code' && to.kind === 'code'
  return (
    <div className="net-ask" style={{ left: Math.max(8, x - 150), top: y + 12 }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="small">
        <strong>{from.label}</strong> <span className="muted">→</span> <strong>{to.label}</strong>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          onPick(name)
        }}
      >
        <input
          autoFocus
          placeholder={tr('Type the relation or choose one…', 'Escribe la relación o elige una…')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        />
      </form>
      <div className="net-rel-list">
        {names
          .filter((n) => !name.trim() || n.toLowerCase().includes(name.trim().toLowerCase()))
          .slice(0, 8)
          .map((n) => (
            <button key={n} className="chip" onClick={() => onPick(n)}>
              {n}
            </button>
          ))}
      </div>
      <div className="muted small">
        {both ? tr('It is saved as a relation between the two codes (shown on their pages and exported).', 'Queda como relación entre los dos códigos (se ve en su ficha y se exporta).') : tr('It is an arrow in the drawing: it joins objects that are not two codes.', 'Es una flecha del dibujo: une objetos que no son dos códigos.')}{' '}
        <button className="linkish" onClick={onCancel}>
          {tr('Cancel', 'Cancelar')}
        </button>
      </div>
    </div>
  )
}

export function NetworkPanel({
  p,
  graphId,
  node,
  edge,
  nodes,
  edit,
  onOpen,
  onAdd,
  onConnect,
  onRemove,
  onClose,
}: {
  p: Project
  graphId: string
  node?: NodeInfo
  edge?: Edge
  nodes: NodeInfo[]
  edit: Edit
  onOpen: (n: NodeInfo) => void
  onAdd: (ids: string[]) => void
  onConnect: (fromVertexId: string, toVertexId: string) => void
  onRemove: () => void
  onClose: () => void
}) {
  const names = useMemo(() => relationNames(p), [p])
  if (node) {
    const present = new Set(nodes.map((n) => n.representedId))
    const extra = node.kind === 'code' && node.representedId ? neighbors(p, node.representedId).filter((id) => !present.has(id)) : []
    const others = nodes.filter((n) => n.id !== node.id)
    return (
      <aside className="net-panel" onPointerDown={(e) => e.stopPropagation()}>
        <button className="ghost icon close" onClick={onClose} title={tr('Close (Esc)', 'Cerrar (Esc)')}>
          <X size={12} />
        </button>
        <div className="muted small">{node.meta}</div>
        <h3>{node.label}</h3>
        {node.kind === 'code' && node.representedId && p.codes[node.representedId].description && (
          <p className="small definition-snippet">{p.codes[node.representedId].description}</p>
        )}
        <div className="net-actions">
          {node.representedId && (
            <button className="ghost small" onClick={() => onOpen(node)}>
              {tr(
                <>
                  Open {node.kind === 'code' ? 'the code' : node.kind === 'memo' ? 'the memo' : node.kind === 'document' ? 'the document' : 'the quote'} →
                </>,
                <>
                  Abrir {node.kind === 'code' ? 'el código' : node.kind === 'memo' ? 'el memo' : node.kind === 'document' ? 'el documento' : 'la cita'} →
                </>,
              )}
            </button>
          )}
          {extra.length > 0 && (
            <button className="ghost small" onClick={() => onAdd(extra)} title={tr('Its relations, its category and its subcodes', 'Sus relaciones, su categoría y sus subcódigos')}>
              <Plus size={13} /> {tr(
                <>
                  Add {extra.length === 1 ? 'the neighboring code' : `${extra.length} neighboring codes`}
                </>,
                <>
                  Agregar {extra.length === 1 ? 'el código vecino' : `${extra.length} códigos vecinos`}
                </>,
              )}
            </button>
          )}
          {others.length > 0 && (
            <select className="ghost-select" value="" aria-label={tr('Relate to another node', 'Relacionar con otro nodo')} onChange={(e) => e.target.value && onConnect(node.id, e.target.value)}>
              <option value="">{tr('Relate to…', 'Relacionar con…')}</option>
              {others.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.label}
                </option>
              ))}
            </select>
          )}
          <button className="ghost danger small" onClick={onRemove} title={tr('The code still exists; it only leaves this network (Del)', 'El código sigue existiendo; solo sale de esta red (Supr)')}>
            {tr('Remove from network', 'Quitar de la red')}
          </button>
        </div>
      </aside>
    )
  }
  if (!edge) return null
  const info = edgeInfo(p, edge)
  const a = nodes.find((n) => n.id === edge.fromVertexId)
  const b = nodes.find((n) => n.id === edge.toVertexId)
  return (
    <aside className="net-panel" onPointerDown={(e) => e.stopPropagation()}>
      <button className="ghost icon close" onClick={onClose} title={tr('Close (Esc)', 'Cerrar (Esc)')}>
        <X size={12} />
      </button>
      <div className="muted small">{info.link ? tr('Relation between codes', 'Relación entre códigos') : tr('Arrow in the drawing', 'Flecha del dibujo')}</div>
      <h3 className="rel-title">
        {a?.label} <span className="muted">{DIRECTIONS.find((d) => d.id === info.direction)?.label}</span> {b?.label}
      </h3>
      <label className="small muted">{tr('Relation', 'Relación')}</label>
      <DraftInput key={edge.id + info.name} className="rel-name" value={info.name} required onCommit={(name) => edit.run(cmdUpdateEdge(p, graphId, edge.id, { name }))} />
      <div className="net-rel-list">
        {names
          .filter((n) => n !== info.name)
          .slice(0, 6)
          .map((n) => (
            <button key={n} className="chip" onClick={() => edit.run(cmdUpdateEdge(p, graphId, edge.id, { name: n }))}>
              {n}
            </button>
          ))}
      </div>
      <div className="net-actions">
        <span className="seg">
          {DIRECTIONS.map((d) => (
            <button key={d.id} className={`ghost small${info.direction === d.id ? ' on' : ''}`} title={d.title} onClick={() => edit.run(cmdUpdateEdge(p, graphId, edge.id, { direction: d.id }))}>
              {d.label}
            </button>
          ))}
        </span>
        <button className="ghost small" onClick={() => edit.run(cmdUpdateEdge(p, graphId, edge.id, { reverse: true }))} title={tr('Turn the arrow around', 'Dar vuelta la flecha')}>
          {tr('Reverse', 'Invertir')}
        </button>
        <button className="ghost danger small" onClick={onRemove} title={tr('Del', 'Supr')}>
          {info.link ? tr('Delete relation', 'Borrar la relación') : tr('Delete arrow', 'Borrar la flecha')}
        </button>
      </div>
      {info.link && <p className="muted small">{tr('The relation is shown on the pages of both codes and in every network that has both.', 'La relación se ve en la ficha de los dos códigos y en todas las redes donde estén los dos.')}</p>}
    </aside>
  )
}
