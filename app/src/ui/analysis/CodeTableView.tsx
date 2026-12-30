// Table of codes × documents (or × groups, or × values of a variable). Each cell opens and shows the
// quotes it counts.

import { useMemo, useState } from 'react'
import { cellQuotes, codeTable, type Column, type ColumnKind } from '../../analysis/query.ts'
import { codeTableDoc, codeTableSheet, quotesDoc, reportFileName } from '../../analysis/reports.ts'
import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx, downloadXlsx } from '../download.ts'
import { codeColor, plural } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { QuoteInContext } from '../QuoteInContext.tsx'

type Show = 'n' | 'pct-col'

export function CodeTableView({ p, go }: { p: Project; go: Go }) {
  const [kindKey, setKindKey] = useState('documento')
  const [includeChildren, setIncludeChildren] = useState(true)
  const [show, setShow] = useState<Show>('n')
  const [hideEmpty, setHideEmpty] = useState(true)
  const [cell, setCell] = useState<{ codeId: string; col: Column } | null>(null)
  const kind = useMemo<ColumnKind>(
    () => (kindKey.startsWith('var:') ? { by: 'variable', variableId: kindKey.slice(4) } : { by: kindKey as 'documento' | 'grupo' }),
    [kindKey],
  )
  const t = useMemo(() => codeTable(p, kind, { includeChildren }), [p, kind, includeChildren])
  const rows = hideEmpty ? t.rows.filter((r) => r.total > 0) : t.rows
  const max = Math.max(1, ...rows.flatMap((r) => r.counts))
  const docGroups = Object.values(p.sets).filter((g) => g.sourceIds.length)
  const vars = Object.values(p.variables)
  const title =
    kind.by === 'documento'
      ? tr('Codes by document', 'Códigos por documento')
      : kind.by === 'grupo'
        ? tr('Codes by group', 'Códigos por grupo')
        : tr('Codes by ', 'Códigos por ') + (p.variables[kind.variableId]?.name ?? 'variable')
  const value = (n: number, i: number) => (show === 'n' ? n || '' : t.columnTotals[i] ? `${Math.round((n / t.columnTotals[i]) * 100)}%` : '')
  const quotes = cell ? cellQuotes(p, cell.codeId, cell.col, includeChildren) : []

  if (!Object.keys(p.codes).length || !p.sourceOrder.length)
    return <div className="empty">{tr('The table appears once the project has documents and codes.', 'La tabla aparece cuando el proyecto tiene documentos y códigos.')}</div>

  return (
    <div className="analysis-pane">
      <div className="filters">
        <div className="filter-row">
          <span className="filter-label">{tr('Columns', 'Columnas')}</span>
          <div className="chips">
            <select value={kindKey} onChange={(e) => {
                setKindKey(e.target.value)
                setCell(null)
              }} aria-label={tr('Table columns', 'Columnas de la tabla')}>
              <option value="documento">{tr('Documents', 'Documentos')}</option>
              {docGroups.length > 0 && <option value="grupo">{tr('Document groups', 'Grupos de documentos')}</option>}
              {vars.map((v) => (
                <option key={v.id} value={`var:${v.id}`}>
                  Variable: {v.name}
                </option>
              ))}
            </select>
            <select value={show} onChange={(e) => setShow(e.target.value as Show)} aria-label={tr('What to show', 'Qué mostrar')}>
              <option value="n">{tr('Number of quotes', 'Número de citas')}</option>
              <option value="pct-col">{tr("% of each column's quotes", '% de las citas de cada columna')}</option>
            </select>
            <label className="toggle">
              <input type="checkbox" checked={includeChildren} onChange={(e) => setIncludeChildren(e.target.checked)} /> {tr('categories include their subcodes', 'categorías suman sus subcódigos')}
            </label>
            <label className="toggle">
              <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} /> {tr('hide codes without quotes', 'ocultar códigos sin citas')}
            </label>
          </div>
        </div>
        {kind.by === 'grupo' && !docGroups.length && <p className="muted small">{tr("Create document groups from each document's page.", 'Crea grupos de documentos desde la ficha de cada documento.')}</p>}
      </div>

      <div className="results-head">
        <strong>{title}</strong>
        <span className="muted small">{tr('Click a cell to see its quotes.', 'Haz clic en una celda para ver sus citas.')}</span>
        <span className="spacer" />
        <button className="ghost small" onClick={() => void downloadDocx(codeTableDoc(p, t, title), reportFileName(p, title, 'docx'))}>
          Word
        </button>
        <button className="ghost small" onClick={() => void downloadXlsx([codeTableSheet(t, title)], reportFileName(p, title, 'xlsx'))}>
          Excel
        </button>
      </div>

      <div className="table-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th className="row-head">{tr('Code', 'Código')}</th>
              {t.columns.map((c) => (
                <th key={c.id} title={c.label}>
                  <span className="col-label">{c.label}</span>
                </th>
              ))}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code.id}>
                <th className="row-head" style={{ paddingLeft: 8 + r.depth * 14 }}>
                  <a onClick={() => go({ tab: 'codigos', codeId: r.code.id })}>
                    <span className="dot" style={{ ['--c' as string]: codeColor(r.code) }} /> {r.code.name}
                  </a>
                </th>
                {r.counts.map((n, i) => {
                  const on = cell?.codeId === r.code.id && cell.col.id === t.columns[i].id
                  return (
                    <td
                      key={t.columns[i].id}
                      className={`${n ? 'hit' : ''}${on ? ' on' : ''}`}
                      style={n ? { ['--a' as string]: String(0.08 + 0.4 * (n / max)) } : undefined}
                      onClick={() => n && setCell(on ? null : { codeId: r.code.id, col: t.columns[i] })}
                    >
                      {value(n, i)}
                    </td>
                  )
                })}
                <td className="total">{r.total || ''}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th className="row-head">{tr('Total quotes', 'Total de citas')}</th>
              {t.columnTotals.map((n, i) => (
                <td key={i}>{n}</td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      {cell && (
        <section className="drill">
          <div className="results-head">
            <strong>
              {p.codes[cell.codeId]?.name} · {cell.col.label}
            </strong>
            <span className="muted small">{plural(quotes.length, tr('quote', 'cita'))}</span>
            <span className="spacer" />
            <button className="ghost small" onClick={() => go({ tab: 'analisis', view: 'citas', filter: { codeIds: [cell.codeId], includeChildren, sourceIds: cell.col.sourceIds } })}>
              {tr('Open in quote search', 'Abrir en el buscador')}
            </button>
            <button
              className="ghost small"
              onClick={() => void downloadDocx(quotesDoc(p, quotes, `${p.codes[cell.codeId]?.name} · ${cell.col.label}`), reportFileName(p, tr(`Quotes ${p.codes[cell.codeId]?.name}`, `Citas ${p.codes[cell.codeId]?.name}`), 'docx'))}
            >
              Word
            </button>
            <button className="ghost small" onClick={() => setCell(null)}>
              {tr('Close', 'Cerrar')}
            </button>
          </div>
          {quotes.map((q) => (
            <QuoteInContext key={q.id} p={p} sel={q} go={go} showSource />
          ))}
        </section>
      )}
    </div>
  )
}
