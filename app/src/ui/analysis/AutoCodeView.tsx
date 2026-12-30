// Auto-code: search for one or more terms in the full text of the documents, review each passage found
// (the word, its sentence or its paragraph) and code the checked ones in one go.

import { Check, ExternalLink, Search, Sparkles, Tag, Undo2 } from 'lucide-react'
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { alreadyCoded, findHits, UNIT_LABEL, type Hit, type Unit } from '../../analysis/autocode.ts'
import { locale, tr } from '../../i18n.ts'
import type { Code, Project } from '../../qdpx/model.ts'
import { cmdAutoCode, makeCode } from '../../store/commands.ts'
import { CodePicker, type Edit } from '../edit.tsx'
import { codeColor, nextColor, plural } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { DocScope } from './DocScope.tsx'
import { scopeSources } from './scope.ts'
import { MOD } from '../keys.ts'

const PAGE = 150

export function AutoCodeView({ p, go, edit, initialTerm }: { p: Project; go: Go; edit: Edit; initialTerm?: string }) {
  const [terms, setTerms] = useState(initialTerm ?? '')
  const [unit, setUnit] = useState<Unit>('oracion')
  const [wholeWord, setWholeWord] = useState(true)
  const [scope, setScope] = useState('')
  const [excluded, setExcluded] = useState<Set<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const [code, setCode] = useState<{ id: string; newCode?: Code } | null>(null)
  const [picking, setPicking] = useState(false)
  const [done, setDone] = useState<{ n: number; created: number; added: number; codeId: string; what: string } | null>(null)

  const q = useDeferredValue(terms)
  const sourceIds = useMemo(() => scopeSources(p, scope), [p, scope])
  const hits = useMemo(() => findHits(p, { terms: q, unit, wholeWord, sourceIds }), [p, q, unit, wholeWord, sourceIds])
  const key = (h: Hit) => `${h.sourceId}:${h.start}:${h.end}`
  const codeId = code?.id
  const coded = useMemo(() => new Set(codeId ? hits.filter((h) => alreadyCoded(p, h, codeId)).map(key) : []), [p, hits, codeId])
  const chosen = hits.filter((h) => !excluded.has(key(h)) && !coded.has(key(h)))
  const docs = new Set(hits.map((h) => h.sourceId)).size
  const codeName = code ? (code.newCode?.name ?? p.codes[code.id]?.name) : undefined
  const textDocs = p.sourceOrder.filter((id) => p.sources[id]?.text).length

  const reset = () => {
    setExcluded(new Set())
    setShown(PAGE)
    setDone(null)
  }
  const apply = () => {
    if (!code || !chosen.length) return
    const cmd = cmdAutoCode(p, { userId: edit.userId }, chosen, code.id, terms.trim(), code.newCode)
    if (!cmd) return
    edit.run(cmd)
    if (code.newCode) setCode({ id: code.id })
    setDone({ n: cmd.created + cmd.added, created: cmd.created, added: cmd.added, codeId: code.id, what: terms.trim() })
    setExcluded(new Set())
  }

  // Grouped by document, in project order.
  const visible = hits.slice(0, shown)
  const groups: { sourceId: string; hits: Hit[] }[] = []
  for (const h of visible) {
    const g = groups[groups.length - 1]
    if (g?.sourceId === h.sourceId) g.hits.push(h)
    else groups.push({ sourceId: h.sourceId, hits: [h] })
  }

  return (
    <div className="analysis-pane autocode">
      <section className="filters">
        <div className="search-wrap">
          <Search size={16} />
          <input
            className="search"
            autoFocus
            placeholder={tr('Terms to search for in the interviews: e.g. stress, tired, exhaustion', 'Términos a buscar en las entrevistas: p. ej. estrés, cansancio, agotamiento')}
            value={terms}
            onChange={(e) => {
              setTerms(e.target.value)
              reset()
            }}
          />
        </div>
        <div className="filter-row">
          <span className="filter-label">{tr('Code', 'Codificar')}</span>
          <div className="chips">
            <div className="seg" role="radiogroup" aria-label={tr('Which passage to code', 'Qué fragmento codificar')}>
              {(Object.keys(UNIT_LABEL) as Unit[]).map((u) => (
                <button
                  key={u}
                  className={`ghost small${unit === u ? ' on' : ''}`}
                  role="radio"
                  aria-checked={unit === u}
                  onClick={() => {
                    setUnit(u)
                    reset()
                  }}
                >
                  {UNIT_LABEL[u]}
                </button>
              ))}
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={wholeWord}
                onChange={(e) => {
                  setWholeWord(e.target.checked)
                  reset()
                }}
              />{' '}
              {tr('whole words only', 'solo palabras completas')}
            </label>
          </div>
        </div>
        <div className="filter-row">
          <span className="filter-label">{tr('Documents', 'Documentos')}</span>
          <div className="chips">
            <DocScope
              p={p}
              value={scope}
              onChange={(v) => {
                setScope(v)
                reset()
              }}
            />
          </div>
        </div>
        <p className="muted small hint-line">
          {tr(
            <>
              Separate several terms with commas: any of them counts. Accents and capitals don't matter. It searches the text of {plural(textDocs, 'document')}{' '}
              (images and the transcripts of audio and video are coded by hand).
            </>,
            <>
              Separa varios términos con coma: cuenta cualquiera de ellos. No importan tildes ni mayúsculas. Busca en el texto de {plural(textDocs, 'documento')}{' '}
              (las imágenes y las transcripciones de audio y video se codifican a mano).
            </>,
          )}
        </p>
      </section>

      {done && (
        <div className="ok-box row-box">
          <Check size={16} />
          <span>
            {tr(
              <>
                Done: {plural(done.n, 'passage')} coded with <strong>{p.codes[done.codeId]?.name}</strong>
                {done.added ? ` (${done.added} ${done.added === 1 ? 'was already a quote' : 'were already quotes'})` : ''}. Undo with <kbd>{MOD}Z</kbd>.
              </>,
              <>
                Listo: {plural(done.n, 'fragmento')} {done.n === 1 ? 'codificado' : 'codificados'} con <strong>{p.codes[done.codeId]?.name}</strong>
                {done.added ? ` (${done.added} ya eran citas)` : ''}. Se deshace con <kbd>{MOD}Z</kbd>.
              </>,
            )}
          </span>
          <span className="spacer" />
          <button className="ghost small" onClick={() => go({ tab: 'codigos', codeId: done.codeId })}>
            <Tag size={13} /> {tr('See the code', 'Ver el código')}
          </button>
        </div>
      )}

      {q.trim() && (
        <div className="results-head">
          <strong>{hits.length.toLocaleString(locale)}</strong>
          <span className="muted">
            {tr(
              <>
                {hits.length === 1 ? 'passage' : 'passages'} in {plural(docs, 'document')}
                {coded.size > 0 && ` · ${coded.size} already ${coded.size === 1 ? 'has' : 'have'} ${codeName}`}
                {excluded.size > 0 && ` · ${excluded.size} unchecked`}
              </>,
              <>
                {hits.length === 1 ? 'fragmento' : 'fragmentos'} en {plural(docs, 'documento')}
                {coded.size > 0 && ` · ${coded.size} ya tienen ${codeName}`}
                {excluded.size > 0 && ` · ${excluded.size} descartados`}
              </>,
            )}
          </span>
          <span className="spacer" />
          {hits.length > 0 && (
            <button className="ghost small" onClick={() => setExcluded(excluded.size ? new Set() : new Set(hits.map(key)))}>
              {excluded.size ? tr('Check all', 'Marcar todos') : tr('Uncheck all', 'Desmarcar todos')}
            </button>
          )}
        </div>
      )}

      {q.trim() && !hits.length && <p className="empty small-empty">{tr(<>No text document contains “{q.trim()}”.</>, <>Ningún documento de texto contiene «{q.trim()}».</>)}</p>}

      {groups.map((g) => (
        <section key={g.sourceId} className="auto-doc">
          <h3 className="result-source">
            <a onClick={() => go({ tab: 'documentos', sourceId: g.sourceId })}>{p.sources[g.sourceId]?.name}</a>
            <span className="muted small"> · {g.hits.length}</span>
          </h3>
          <ul className="auto-list">
            {g.hits.map((h) => {
              const k = key(h)
              const has = coded.has(k)
              const on = !has && !excluded.has(k)
              return (
                <li key={k} className={`auto-hit${on ? '' : ' off'}${has ? ' has' : ''}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={has}
                      onChange={() =>
                        setExcluded((s) => {
                          const n = new Set(s)
                          if (n.has(k)) n.delete(k)
                          else n.add(k)
                          return n
                        })
                      }
                    />
                    <span className="auto-text">
                      <Excerpt text={p.sources[h.sourceId].text ?? ''} hit={h} />
                    </span>
                  </label>
                  {has ? (
                    <span className="code-chip static" style={{ ['--c' as string]: code ? codeColor(p.codes[code.id]) : undefined }}>
                      {tr('already coded', 'ya codificado')}
                    </span>
                  ) : (
                    <button className="icon-btn" title={tr('See in the document', 'Ver en el documento')} onClick={() => go({ tab: 'documentos', sourceId: h.sourceId })}>
                      <ExternalLink size={14} />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {hits.length > shown && (
        <button className="ghost" onClick={() => setShown(shown + PAGE)}>
          {tr(
            <>
              Show {Math.min(PAGE, hits.length - shown)} more (of {hits.length - shown} left)
            </>,
            <>
              Mostrar {Math.min(PAGE, hits.length - shown)} más (de {hits.length - shown} que faltan)
            </>,
          )}
        </button>
      )}

      {hits.length > 0 && (
        <div className="auto-bar">
          <Sparkles size={16} className="auto-bar-icon" />
          <span>
            <strong>{chosen.length.toLocaleString(locale)}</strong> {chosen.length === 1 ? tr('passage checked', 'fragmento marcado') : tr('passages checked', 'fragmentos marcados')}
            {hits.length > shown && <span className="muted">{tr(' (including those not shown)', ' (incluye los que no se muestran)')}</span>}
          </span>
          <span className="spacer" />
          <div className="auto-code-pick">
            <button className="ghost" onClick={() => setPicking((x) => !x)}>
              {codeName ? (
                <>
                  <span className="dot" style={{ ['--c' as string]: code?.newCode ? code.newCode.color : codeColor(p.codes[code!.id]) }} /> {codeName}
                  {code?.newCode && <span className="muted small">{tr(' (new)', ' (nuevo)')}</span>}
                </>
              ) : (
                <>
                  <Tag size={14} /> {tr('Choose code…', 'Elegir código…')}
                </>
              )}
            </button>
            {picking && (
              <div className="auto-picker">
                <CodePicker
                  p={p}
                  placeholder={tr('Find or create the code…', 'Buscar o crear el código…')}
                  onPick={(id) => {
                    setCode({ id })
                    setPicking(false)
                    setDone(null)
                  }}
                  onCreate={(name) => {
                    const c = makeCode(name, undefined, nextColor(p))
                    setCode({ id: c.id, newCode: c })
                    setPicking(false)
                    setDone(null)
                  }}
                  onClose={() => setPicking(false)}
                />
              </div>
            )}
          </div>
          <button className="primary" disabled={!code || !chosen.length} onClick={apply}>
            {tr(<>Code {chosen.length.toLocaleString(locale)}</>, <>Codificar {chosen.length.toLocaleString(locale)}</>)}
          </button>
          {done && (
            <span className="muted small undo-hint">
              <Undo2 size={13} /> {MOD}Z
            </span>
          )}
        </div>
      )}
    </div>
  )
}

/** The passage with its matches marked; if it is very long, it is trimmed around them. */
function Excerpt({ text, hit }: { text: string; hit: Hit }) {
  const MAX = 420
  let s = hit.start
  let e = hit.end
  let pre = ''
  let post = ''
  if (e - s > MAX) {
    const m = hit.matches[0]
    s = Math.max(hit.start, m.start - 160)
    e = Math.min(hit.end, s + MAX)
    if (s > hit.start) pre = '…'
    if (e < hit.end) post = '…'
  }
  const parts: ReactNode[] = []
  let at = s
  for (const m of hit.matches) {
    if (m.end <= s || m.start >= e) continue
    const ms = Math.max(m.start, s)
    if (ms > at) parts.push(text.slice(at, ms))
    parts.push(<mark key={ms}>{text.slice(ms, Math.min(m.end, e))}</mark>)
    at = Math.min(m.end, e)
  }
  if (at < e) parts.push(text.slice(at, e))
  return (
    <>
      {pre}
      {parts}
      {post}
    </>
  )
}
