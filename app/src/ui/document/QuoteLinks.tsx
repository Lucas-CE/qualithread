// Links from a quote to other quotes (“contradicts”, “supports”…): the list on the quote card and the search box to
// choose which other quote to link it to.

import { ArrowLeft, ArrowRight, ArrowRightLeft, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type SyntheticEvent } from 'react'
import { tr } from '../../i18n.ts'
import { fold, quoteText } from '../../analysis/query.ts'
import type { Project, Selection } from '../../qdpx/model.ts'
import { cmdDeleteQuoteLink, cmdLinkQuotes, cmdUpdateQuoteLink, quoteLinks, quoteRelations } from '../../store/links.ts'
import type { Edit } from '../edit.tsx'
import type { Go } from '../nav.ts'

const stop = (e: SyntheticEvent) => e.stopPropagation()

function clip(s: string, n: number): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}

/** List of the quote's links. With the card active they can be changed, reversed and removed. */
export function QuoteLinkList({ p, quotationId, active, go, edit }: { p: Project; quotationId: string; active: boolean; go: Go; edit: Edit }) {
  const links = useMemo(() => quoteLinks(p, quotationId), [p, quotationId])
  const relations = useMemo(() => quoteRelations(p), [p])
  if (!links.length) return null
  return (
    <ul className="qlinks" aria-label={tr('Links to other quotes', 'Vínculos con otras citas')}>
      {links.map(({ link, other, outgoing }) => {
        const doc = p.sources[other.sourceId]?.name ?? ''
        const text = clip(quoteText(p, other) || other.name, 90)
        const open = (e: ReactMouseEvent) => {
          e.stopPropagation()
          go({ tab: 'documentos', sourceId: other.sourceId, selectionId: other.id })
        }
        return (
          <li key={link.id} className={outgoing ? 'out' : 'in'}>
            <span className="qlink-dir" title={outgoing ? tr('This quote → the other', 'Esta cita → la otra') : tr('The other → this quote', 'La otra → esta cita')}>
              {outgoing ? <ArrowRight size={12} /> : <ArrowLeft size={12} />}
            </span>
            {active ? (
              <select
                className="qlink-rel"
                value={link.name ?? ''}
                onClick={stop}
                onChange={(e) => edit.run(cmdUpdateQuoteLink(p, link.id, { name: e.target.value }))}
                title={outgoing ? tr('This quote … the other', 'Esta cita … la otra') : tr('The other quote … this one', 'La otra cita … esta')}
              >
                {[...new Set([link.name ?? '', ...relations])].filter(Boolean).map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            ) : (
              <span className="qlink-rel">{link.name}</span>
            )}
            <button className="qlink-other" onClick={open} title={`${doc}: ${quoteText(p, other)}`}>
              <span className="qlink-text">{tr(`“${text}”`, `«${text}»`)}</span>
              <span className="qlink-doc">{doc}</span>
            </button>
            {active && (
              <span className="qlink-actions">
                <button className="icon-btn tiny" title={tr('Reverse the direction', 'Invertir el sentido')} onClick={(e) => (stop(e), edit.run(cmdUpdateQuoteLink(p, link.id, { reverse: true })))}>
                  <ArrowRightLeft size={12} />
                </button>
                <button className="icon-btn tiny" title={tr('Remove the link', 'Quitar el vínculo')} onClick={(e) => (stop(e), edit.run(cmdDeleteQuoteLink(p, link.id)))}>
                  <X size={12} />
                </button>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Search box for another quote (from any document) to link it to this one, choosing the relation. */
export function QuoteLinkPicker({ p, from, edit, onClose }: { p: Project; from: Selection; edit: Edit; onClose: () => void }) {
  const relations = useMemo(() => quoteRelations(p), [p])
  const [rel, setRel] = useState(relations[0])
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDivElement>(null)

  // All quotes with their text already normalized, only once per project.
  const all = useMemo(
    () =>
      p.sourceOrder.flatMap((sid) =>
        p.sources[sid].selectionIds
          .map((id) => p.selections[id])
          .filter((s) => s && s.id !== from.id && s.anchor.kind !== 'whole')
          .map((s) => {
            const text = quoteText(p, s) || s.name
            const codes = s.codingIds.map((c) => p.codes[p.codings[c]?.codeId]?.name).filter(Boolean)
            return { s, text, doc: p.sources[sid].name, hay: fold([text, s.name, p.sources[sid].name, ...codes].join('\n')) }
          }),
      ),
    [p, from.id],
  )
  const options = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean)
    const hits = words.length ? all.filter((o) => words.every((w) => o.hay.includes(w))) : all.filter((o) => o.s.sourceId === from.sourceId)
    return hits.slice(0, 40)
  }, [all, q, from.sourceId])
  const sel = Math.min(i, Math.max(0, options.length - 1))

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])
  useEffect(() => {
    ref.current?.querySelector('.picker-opt.on')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const choose = (k: number) => {
    const o = options[k]
    if (!o) return
    const cmd = cmdLinkQuotes(p, from.id, o.s.id, rel)
    if (cmd) edit.run(cmd)
    onClose()
  }

  return (
    <div className="picker qlink-picker" ref={ref} onMouseDown={stop} onClick={stop}>
      <div className="qlink-picker-head">
        <span className="muted small">{tr('This quote', 'Esta cita')}</span>
        <input
          className="qlink-rel-input"
          list="qlink-relations"
          value={rel}
          onChange={(e) => setRel(e.target.value)}
          aria-label={tr('Relation', 'Relación')}
          title={tr('Relation (choose one or type another)', 'Relación (elige una o escribe otra)')}
        />
        <datalist id="qlink-relations">
          {relations.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <span className="muted small">{tr('to…', 'a…')}</span>
      </div>
      <input
        autoFocus
        value={q}
        placeholder={tr('Search for the other quote by text, document or code…', 'Buscar la otra cita por texto, documento o código…')}
        onChange={(e) => {
          setQ(e.target.value)
          setI(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setI(Math.min(sel + 1, options.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setI(Math.max(sel - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            choose(sel)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      />
      <ul className="picker-list">
        {options.map((o, k) => (
          <li key={o.s.id}>
            <button className={`picker-opt qlink-opt${k === sel ? ' on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => choose(k)}>
              <span className="label">{tr(`“${clip(o.text, 120)}”`, `«${clip(o.text, 120)}»`)}</span>
              <span className="path">{o.doc}</span>
            </button>
          </li>
        ))}
        {options.length === 0 && <li className="muted small picker-empty">{q ? tr('No quote matches the search.', 'Ninguna cita calza con la búsqueda.') : tr('This document has no other quotes: search in the rest.', 'Este documento no tiene otras citas: busca en los demás.')}</li>}
      </ul>
      {!q && options.length > 0 && <p className="muted small qlink-hint">{tr('Quotes from this document. Type to search the whole project.', 'Citas de este documento. Escribe para buscar en todo el proyecto.')}</p>}
    </div>
  )
}
