// Quote search: combines filters by code (include, exclude and relation to another code), document, group,
// variable, author and text, and exports what is shown to Word or Excel.

import { Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { describeFilter, filterQuotes, formatValue, NEAR_CHARS, NEAR_MS, pruneFilter, RELATION_LABELS, type QuoteFilter, type Relation } from '../../analysis/query.ts'
import { quotesDoc, quotesSheet, reportFileName } from '../../analysis/reports.ts'
import { locale, tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx, downloadXlsx } from '../download.ts'
import { CodePicker } from '../edit.tsx'
import { codeColor, plural } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { QuoteInContext } from '../QuoteInContext.tsx'

const PAGE = 100

/** Chips of the chosen codes, each with its button to remove it. */
function CodeChips({ p, ids, onRemove }: { p: Project; ids: string[]; onRemove: (id: string) => void }) {
  return ids.map((id) => (
    <span key={id} className="code-chip-wrap">
      <span className="code-chip static" style={{ ['--c' as string]: codeColor(p.codes[id]) }}>
        {p.codes[id]?.name}
      </span>
      <button className="chip-x" title={tr('Remove', 'Quitar')} onClick={() => onRemove(id)}>
        <X size={12} />
      </button>
    </span>
  ))
}

export function QuoteSearch({ p, go, initial }: { p: Project; go: Go; initial?: QuoteFilter }) {
  const [raw, setF] = useState<QuoteFilter>(() => ({ codeMode: 'any', includeChildren: true, ...initial }))
  // What was deleted from the project (a code, a person…) stops filtering instead of leaving the search at 0.
  const f = useMemo(() => pruneFilter(p, raw), [p, raw])
  /** which list of codes is being chosen: the ones it must have, the ones it must not, or those of the relation */
  const [picking, setPicking] = useState<'codes' | 'exclude' | 'near' | null>(null)
  const [shown, setShown] = useState(PAGE)
  const set = (patch: Partial<QuoteFilter>) => {
    setF((x) => ({ ...pruneFilter(p, x), ...patch }))
    setShown(PAGE)
  }
  const quotes = useMemo(() => filterQuotes(p, f), [p, f])
  const docGroups = Object.values(p.sets).filter((g) => g.sourceIds.length)
  const vars = Object.values(p.variables)
  const valuesOf = (variableId: string) =>
    [...new Set(p.sourceOrder.map((id) => formatValue(p.sources[id].variableValues.find((v) => v.variableId === variableId)?.value)))].sort((a, b) =>
      a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, locale, { numeric: true }),
    )
  const varValues = f.variable ? valuesOf(f.variable.variableId) : []
  const hasAv = p.sourceOrder.some((id) => p.sources[id]?.kind === 'audio' || p.sources[id]?.kind === 'video')
  const users = Object.values(p.users).sort((a, b) => a.name.localeCompare(b.name, locale))
  const active = !!(
    f.authorId !== undefined ||
    f.codeIds?.length ||
    f.uncoded ||
    f.excludeCodeIds?.length ||
    f.near ||
    f.sourceIds?.length ||
    f.setIds?.length ||
    f.variable ||
    f.text?.trim()
  )
  const pickerList = picking === 'exclude' ? f.excludeCodeIds : picking === 'near' ? f.near?.codeIds : f.codeIds
  const title = describeFilter(p, f)
  // With a single code, the file carries its name (“Thesis - Quotes for Community.docx”): easy to spot in Downloads.
  const onlyCode = f.codeIds?.length === 1 && !f.text?.trim() && !f.sourceIds?.length && !f.setIds?.length && !f.variable ? p.codes[f.codeIds[0]] : undefined
  const fileWhat = onlyCode ? tr(`Quotes for ${onlyCode.name}`, `Citas de ${onlyCode.name}`) : tr('Quotes', 'Citas')

  const picker = (
    <CodePicker
      p={p}
      codableOnly={false}
      exclude={pickerList ?? []}
      placeholder={tr('Find code…', 'Buscar código…')}
      onPick={(id) => {
        if (picking === 'exclude') set({ excludeCodeIds: [...(f.excludeCodeIds ?? []), id] })
        else if (picking === 'near' && f.near) set({ near: { ...f.near, codeIds: [...f.near.codeIds, id] } })
        else set({ codeIds: [...(f.codeIds ?? []), id] })
        setPicking(null)
      }}
      onClose={() => setPicking(null)}
    />
  )

  const visible = quotes.slice(0, shown)
  return (
    <div className="analysis-pane">
      <div className="filters">
        <input
          className="search"
          type="search"
          placeholder={tr('Search the text of quotes, comments and codes…', 'Buscar en el texto de las citas, comentarios y códigos…')}
          value={f.text ?? ''}
          onChange={(e) => set({ text: e.target.value })}
        />
        <div className="filter-row">
          <span className="filter-label">{tr('Codes', 'Códigos')}</span>
          <div className="chips">
            <CodeChips p={p} ids={f.codeIds ?? []} onRemove={(id) => set({ codeIds: f.codeIds!.filter((x) => x !== id) })} />
            {picking !== 'codes' && !f.uncoded && (
              <button className="ghost small" onClick={() => setPicking('codes')}>
                <Plus size={13} /> {tr('code', 'código')}
              </button>
            )}
            {(f.codeIds?.length ?? 0) > 1 && (
              <select value={f.codeMode} onChange={(e) => set({ codeMode: e.target.value as 'any' | 'all' })} aria-label={tr('How to combine the codes', 'Cómo combinar los códigos')}>
                <option value="any">{tr('with any of them', 'con alguno de ellos')}</option>
                <option value="all">{tr('with all of them', 'con todos a la vez')}</option>
              </select>
            )}
            {!!(f.codeIds?.length || f.excludeCodeIds?.length || f.near?.codeIds.length) && (
              <label className="toggle">
                <input type="checkbox" checked={!!f.includeChildren} onChange={(e) => set({ includeChildren: e.target.checked })} /> {tr('include subcodes', 'incluir subcódigos')}
              </label>
            )}
            {!f.codeIds?.length && (
              <label className="toggle">
                <input type="checkbox" checked={!!f.uncoded} onChange={(e) => set({ uncoded: e.target.checked })} /> {tr('only uncoded quotes', 'solo citas sin código')}
              </label>
            )}
          </div>
        </div>
        {picking === 'codes' && picker}
        {!f.uncoded && (
          <div className="filter-row">
            <span className="filter-label">{tr('Without', 'Sin códigos')}</span>
            <div className="chips">
              <CodeChips p={p} ids={f.excludeCodeIds ?? []} onRemove={(id) => set({ excludeCodeIds: f.excludeCodeIds!.filter((x) => x !== id) })} />
              {picking !== 'exclude' && (
                <button className="ghost small" onClick={() => setPicking('exclude')} title={tr('Show only quotes that do not have this code', 'Mostrar solo citas que no tengan este código')}>
                  <Plus size={13} /> {tr('exclude code', 'excluir código')}
                </button>
              )}
            </div>
          </div>
        )}
        {picking === 'exclude' && picker}
        <div className="filter-row">
          <span className="filter-label">{tr('Relation', 'Relación')}</span>
          <div className="chips">
            {!f.near ? (
              <button
                className="ghost small"
                title={tr('Quotes that overlap, are inside, near, before or after quotes of another code', 'Citas que se superponen, están dentro, cerca, antes o después de citas de otro código')}
                onClick={() => {
                  set({ near: { codeIds: [], relation: 'superpone' } })
                  setPicking('near')
                }}
              >
                <Plus size={13} /> {tr('relation to another code', 'relación con otro código')}
              </button>
            ) : (
              <>
                <span className="muted small">{tr('the quote', 'la cita')}</span>
                <select value={f.near.relation} onChange={(e) => set({ near: { ...f.near!, relation: e.target.value as Relation } })} aria-label={tr('Relation', 'Relación')}>
                  {(Object.keys(RELATION_LABELS) as Relation[]).map((r) => (
                    <option key={r} value={r}>
                      {RELATION_LABELS[r]}
                    </option>
                  ))}
                </select>
                <span className="muted small">{tr('a quote of', 'una cita de')}</span>
                <CodeChips p={p} ids={f.near.codeIds} onRemove={(id) => set({ near: { ...f.near!, codeIds: f.near!.codeIds.filter((x) => x !== id) } })} />
                {picking !== 'near' && (
                  <button className="ghost small" onClick={() => setPicking('near')}>
                    <Plus size={13} /> {tr('code', 'código')}
                  </button>
                )}
                {f.near.relation === 'cerca' && (
                  <span className="near-distance">
                    {tr('within', 'a')}
                    <input
                      type="number"
                      min={0}
                      step={50}
                      value={f.near.distance ?? NEAR_CHARS}
                      onChange={(e) => set({ near: { ...f.near!, distance: Math.max(0, Number(e.target.value) || 0) } })}
                      aria-label={tr('Maximum distance in characters', 'Distancia máxima en caracteres')}
                    />
                    {tr('characters', 'caracteres o menos')}
                    {hasAv && (
                      <>
                        {' '}
                        {tr('(audio and video:', '(audio y video:')}
                        <input
                          type="number"
                          min={0}
                          step={5}
                          value={(f.near.distanceMs ?? NEAR_MS) / 1000}
                          onChange={(e) => set({ near: { ...f.near!, distanceMs: Math.max(0, Number(e.target.value) || 0) * 1000 } })}
                          aria-label={tr('Maximum distance in seconds for audio and video', 'Distancia máxima en segundos para audio y video')}
                        />
                        s)
                      </>
                    )}
                  </span>
                )}
                <button
                  className="chip-x"
                  title={tr('Remove the relation', 'Quitar la relación')}
                  onClick={() => {
                    set({ near: undefined })
                    if (picking === 'near') setPicking(null)
                  }}
                >
                  <X size={12} />
                </button>
              </>
            )}
          </div>
        </div>
        {picking === 'near' && f.near && picker}
        <div className="filter-row">
          <span className="filter-label">{tr('Documents', 'Documentos')}</span>
          <div className="chips">
            <select
              value={f.sourceIds?.[0] ?? ''}
              onChange={(e) => set({ sourceIds: e.target.value ? [e.target.value] : undefined })}
              aria-label={tr('Document', 'Documento')}
            >
              <option value="">{tr('All documents', 'Todos los documentos')}</option>
              {p.sourceOrder.map((id) => (
                <option key={id} value={id}>
                  {p.sources[id].name}
                </option>
              ))}
            </select>
            {docGroups.length > 0 && (
              <select value={f.setIds?.[0] ?? ''} onChange={(e) => set({ setIds: e.target.value ? [e.target.value] : undefined })} aria-label={tr('Document group', 'Grupo de documentos')}>
                <option value="">{tr('Any group', 'Cualquier grupo')}</option>
                {docGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {tr('Group:', 'Grupo:')} {g.name}
                  </option>
                ))}
              </select>
            )}
            {vars.length > 0 && (
              <select
                value={f.variable?.variableId ?? ''}
                onChange={(e) => set({ variable: e.target.value ? { variableId: e.target.value, value: valuesOf(e.target.value)[0] ?? '' } : undefined })}
                aria-label="Variable"
              >
                <option value="">{tr('Any variable', 'Cualquier variable')}</option>
                {vars.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            )}
            {f.variable && (
              <select value={f.variable.value} onChange={(e) => set({ variable: { ...f.variable!, value: e.target.value } })} aria-label={tr('Variable value', 'Valor de la variable')}>
                {varValues.map((v) => (
                  <option key={v} value={v}>
                    {v || tr('(no value)', '(sin valor)')}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        {users.length > 0 && (
          <div className="filter-row">
            <span className="filter-label">{tr('Author', 'Autor')}</span>
            <div className="chips">
              <select
                value={f.authorId ?? '*'}
                onChange={(e) => set({ authorId: e.target.value === '*' ? undefined : e.target.value })}
                aria-label={tr('Who created or coded the quote', 'Quién creó o codificó la cita')}
              >
                <option value="*">{tr('Anyone', 'Cualquier persona')}</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
                <option value="">{tr('No author', 'Sin autor')}</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <div className="results-head">
        <strong>{plural(quotes.length, tr('quote', 'cita'))}</strong>
        <span className="muted small">{title}</span>
        {active && (
          <button className="ghost small" onClick={() => {
              set({ codeIds: [], uncoded: false, excludeCodeIds: undefined, near: undefined, sourceIds: undefined, setIds: undefined, variable: undefined, authorId: undefined, text: '' })
              setPicking(null)
            }}>
            {tr('Clear filters', 'Limpiar filtros')}
          </button>
        )}
        <span className="spacer" />
        <button className="ghost small" disabled={!quotes.length} onClick={() => void downloadDocx(quotesDoc(p, quotes, title), reportFileName(p, fileWhat, 'docx'))}>
          Word
        </button>
        <button className="ghost small" disabled={!quotes.length} onClick={() => void downloadXlsx([quotesSheet(p, quotes)], reportFileName(p, fileWhat, 'xlsx'))}>
          Excel
        </button>
      </div>

      {quotes.length === 0 && (
        <div className="empty small-empty">{Object.keys(p.selections).length ? tr('No quote matches these filters.', 'Ninguna cita cumple estos filtros.') : tr('There are no quotes yet: select text in a document to create the first one.', 'Todavía no hay citas: selecciona texto en un documento para crear la primera.')}</div>
      )}
      <div className="results">
        {visible.map((q, k) => {
          const head = k === 0 || visible[k - 1].sourceId !== q.sourceId
          return (
            <div key={q.id}>
              {head && (
                <h3 className="result-source">
                  <a onClick={() => go({ tab: 'documentos', sourceId: q.sourceId })}>{p.sources[q.sourceId]?.name}</a>
                </h3>
              )}
              <QuoteInContext p={p} sel={q} go={go} />
            </div>
          )
        })}
        {quotes.length > shown && (
          <button className="ghost" onClick={() => setShown((n) => n + PAGE)}>
            {tr(
              <>
                Show {Math.min(PAGE, quotes.length - shown)} more ({quotes.length - shown} left)
              </>,
              <>
                Mostrar {Math.min(PAGE, quotes.length - shown)} más (quedan {quotes.length - shown})
              </>,
            )}
          </button>
        )}
      </div>
    </div>
  )
}
