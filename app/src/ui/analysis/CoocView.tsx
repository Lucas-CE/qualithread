// Code co-occurrence: which codes appear together (in the same quote or in quotes that overlap). Each cell
// opens so the quotes can be read.

import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { cooccurrence, filterSources } from '../../analysis/query.ts'
import { coocSheet, quotesDoc, reportFileName } from '../../analysis/reports.ts'
import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx, downloadXlsx } from '../download.ts'
import { CodePicker } from '../edit.tsx'
import { codeColor, plural, selectionsByCode } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { QuoteInContext } from '../QuoteInContext.tsx'

const DEFAULT_N = 12

function mostUsed(p: Project, n: number): string[] {
  const by = selectionsByCode(p)
  return Object.values(p.codes)
    .filter((c) => (by.get(c.id)?.length ?? 0) > 0)
    .sort((a, b) => (by.get(b.id)?.length ?? 0) - (by.get(a.id)?.length ?? 0))
    .slice(0, n)
    .map((c) => c.id)
}

export function CoocView({ p, go }: { p: Project; go: Go }) {
  const [codeIds, setCodeIds] = useState<string[]>(() => mostUsed(p, DEFAULT_N))
  const [coef, setCoef] = useState(false)
  const [setId, setSetId] = useState('')
  const [picking, setPicking] = useState(false)
  const [cell, setCell] = useState<[number, number] | null>(null)
  const only = useMemo(() => (setId ? filterSources(p, { setIds: [setId] }) : undefined), [p, setId])
  const m = useMemo(() => cooccurrence(p, codeIds, only), [p, codeIds, only])
  const maxN = Math.max(1, ...m.codes.flatMap((_, i) => m.codes.map((__, j) => (i === j ? 0 : m.cell(i, j).n))))
  const docGroups = Object.values(p.sets).filter((g) => g.sourceIds.length)
  const pair = cell ? m.cell(cell[0], cell[1]) : undefined

  if (!Object.keys(p.codings).length) return <div className="empty">{tr('Co-occurrence appears once there are coded quotes.', 'La co-ocurrencia aparece cuando hay citas codificadas.')}</div>

  return (
    <div className="analysis-pane">
      <div className="filters">
        <div className="filter-row">
          <span className="filter-label">{tr('Codes', 'Códigos')}</span>
          <div className="chips">
            {m.codes.map((c) => (
              <span key={c.id} className="code-chip-wrap">
                <span className="code-chip static" style={{ ['--c' as string]: codeColor(c) }}>
                  {c.name}
                </span>
                <button
                  className="chip-x"
                  title={tr('Remove from the table', 'Quitar de la tabla')}
                  onClick={() => {
                    setCodeIds(codeIds.filter((x) => x !== c.id))
                    setCell(null)
                  }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {!picking && (
              <button className="ghost small" onClick={() => setPicking(true)}>
                <Plus size={13} /> {tr('code', 'código')}
              </button>
            )}
            <button className="ghost small" onClick={() => (setCodeIds(mostUsed(p, DEFAULT_N)), setCell(null))} title={tr('The most frequent', 'Los más frecuentes')}>
              {tr(<>{DEFAULT_N} most used</>, <>Los {DEFAULT_N} más usados</>)}
            </button>
          </div>
        </div>
        {picking && (
          <CodePicker
            p={p}
            codableOnly={false}
            exclude={codeIds}
            placeholder={tr('Add code…', 'Agregar código…')}
            onPick={(id) => {
              setCodeIds([...codeIds, id])
              setPicking(false)
            }}
            onClose={() => setPicking(false)}
          />
        )}
        <div className="filter-row">
          <span className="filter-label">{tr('Show', 'Mostrar')}</span>
          <div className="chips">
            <select value={coef ? 'c' : 'n'} onChange={(e) => setCoef(e.target.value === 'c')} aria-label={tr('What to show', 'Qué mostrar')}>
              <option value="n">{tr('Times they coincide', 'Veces que coinciden')}</option>
              <option value="c">{tr('Coefficient c (0 to 1)', 'Coeficiente c (0 a 1)')}</option>
            </select>
            {docGroups.length > 0 && (
              <select value={setId} onChange={(e) => (setSetId(e.target.value), setCell(null))} aria-label={tr('Only one document group', 'Solo un grupo de documentos')}>
                <option value="">{tr('In all documents', 'En todos los documentos')}</option>
                {docGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {tr('Only group:', 'Solo grupo:')} {g.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      </div>

      <div className="results-head">
        <strong>{tr('Code co-occurrence', 'Co-ocurrencia de códigos')}</strong>
        <span className="muted small">
          {tr('They coincide if they are in the same quote or in quotes that overlap. c = co-occurrences ÷ (quotes of A + quotes of B − co-occurrences).', 'Coinciden si están en la misma cita o en citas que se superponen. c = coincidencias ÷ (citas de A + citas de B − coincidencias).')}
        </span>
        <span className="spacer" />
        <button className="ghost small" disabled={!m.codes.length} onClick={() => void downloadXlsx([coocSheet(m, false), coocSheet(m, true)], reportFileName(p, tr('Co-occurrence', 'Co-ocurrencia'), 'xlsx'))}>
          Excel
        </button>
      </div>

      {m.codes.length < 2 ? (
        <div className="empty small-empty">{tr('Choose at least two codes.', 'Elige al menos dos códigos.')}</div>
      ) : (
        <div className="table-wrap">
          <table className="matrix cooc">
            <thead>
              <tr>
                <th className="row-head" />
                {m.codes.map((c) => (
                  <th key={c.id} title={c.name}>
                    <span className="col-label">{c.name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {m.codes.map((a, i) => (
                <tr key={a.id}>
                  <th className="row-head">
                    <a onClick={() => go({ tab: 'codigos', codeId: a.id })}>
                      <span className="dot" style={{ ['--c' as string]: codeColor(a) }} /> {a.name} <span className="muted">({m.totals[i]})</span>
                    </a>
                  </th>
                  {m.codes.map((b, j) => {
                    if (i === j) return <td key={b.id} className="diag" />
                    const x = m.cell(i, j)
                    const on = !!cell && ((cell[0] === i && cell[1] === j) || (cell[0] === j && cell[1] === i))
                    return (
                      <td
                        key={b.id}
                        className={`${x.n ? 'hit' : ''}${on ? ' on' : ''}`}
                        style={x.n ? { ['--a' as string]: String(0.08 + 0.4 * (coef ? x.c : x.n / maxN)) } : undefined}
                        onClick={() => x.n && setCell(on ? null : [i, j])}
                        title={tr(`${a.name} and ${b.name}: ${x.n} (c = ${x.c.toFixed(2)})`, `${a.name} y ${b.name}: ${x.n} (c = ${x.c.toFixed(2)})`)}
                      >
                        {x.n ? (coef ? x.c.toFixed(2) : x.n) : ''}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {cell && pair && (
        <section className="drill">
          <div className="results-head">
            <strong>
              {m.codes[cell[0]].name} + {m.codes[cell[1]].name}
            </strong>
            <span className="muted small">
              {plural(pair.n, tr('co-occurrence', 'coincidencia'))} · {plural(pair.quotes.length, tr('quote', 'cita'))}
            </span>
            <span className="spacer" />
            <button
              className="ghost small"
              onClick={() =>
                void downloadDocx(
                  quotesDoc(p, pair.quotes, `${m.codes[cell[0]].name} + ${m.codes[cell[1]].name}`),
                  reportFileName(p, tr(`Co-occurrence ${m.codes[cell[0]].name} and ${m.codes[cell[1]].name}`, `Co-ocurrencia ${m.codes[cell[0]].name} y ${m.codes[cell[1]].name}`), 'docx'),
                )
              }
            >
              Word
            </button>
            <button className="ghost small" onClick={() => setCell(null)}>
              {tr('Close', 'Cerrar')}
            </button>
          </div>
          {pair.quotes.map((q) => (
            <QuoteInContext key={q.id} p={p} sel={q} go={go} showSource />
          ))}
        </section>
      )}
    </div>
  )
}
