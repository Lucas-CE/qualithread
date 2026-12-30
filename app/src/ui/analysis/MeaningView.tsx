// Search by meaning: the paragraphs or sentences most similar to a phrase, or to the quotes of a code, even if
// they share no words. Used to find where else a topic appears and code it in one go.
// It runs with a model on this computer (the same one as the code suggestions).

import { Brain, Check, ExternalLink, Search, Tag } from 'lucide-react'
import { useMemo, useState } from 'react'
import { embedTexts, type EmbedProgress } from '../../ai/embed.ts'
import { coveredByCode, passages, rankByMeaning, type MeaningUnit, type Passage } from '../../analysis/meaning.ts'
import { quoteText } from '../../analysis/query.ts'
import { locale, tr } from '../../i18n.ts'
import type { Code, Project } from '../../qdpx/model.ts'
import { cmdAutoCode, makeCode } from '../../store/commands.ts'
import { CodePicker, type Edit } from '../edit.tsx'
import { codeColor, nextColor, plural } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { DocScope } from './DocScope.tsx'
import { scopeSources } from './scope.ts'
import { MOD } from '../keys.ts'

const PAGE = 30
type Mode = 'frase' | 'codigo'
type Found = { passage: Passage; score: number }

export function MeaningView({ p, go, edit }: { p: Project; go: Go; edit: Edit }) {
  const [mode, setMode] = useState<Mode>('frase')
  const [phrase, setPhrase] = useState('')
  const [fromCode, setFromCode] = useState<string | null>(null)
  const [unit, setUnit] = useState<MeaningUnit>('parrafo')
  const [scope, setScope] = useState('')
  const [skipQuestions, setSkipQuestions] = useState(true)
  const [busy, setBusy] = useState<EmbedProgress | 'start' | null>(null)
  const [error, setError] = useState('')
  const [found, setFound] = useState<{ what: string; head: string; list: Found[] } | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const [code, setCode] = useState<{ id: string; newCode?: Code } | null>(null)
  const [picking, setPicking] = useState<'from' | 'target' | null>(null)
  const [done, setDone] = useState<{ n: number; codeId: string } | null>(null)

  const sourceIds = useMemo(() => scopeSources(p, scope), [p, scope])
  const key = (x: Passage) => `${x.sourceId}:${x.start}:${x.end}`
  const codeQuotes = (codeId: string) =>
    Object.values(p.codings)
      .filter((c) => c.codeId === codeId)
      .map((c) => p.selections[c.selectionId])
      .filter((q) => q && (q.anchor.kind === 'text' || q.anchor.kind === 'transcript'))
      .map((q) => quoteText(p, q).replace(/\s+/g, ' ').trim())
      .filter((t) => t.length >= 3)

  const search = async () => {
    const queries = mode === 'frase' ? [phrase.trim()].filter(Boolean) : fromCode ? [...new Set(codeQuotes(fromCode))] : []
    if (!queries.length) return
    const ps = passages(p, unit, sourceIds, skipQuestions)
    setBusy('start')
    setError('')
    setDone(null)
    try {
      const vecs = await embedTexts([...queries, ...ps.map((x) => x.text)], setBusy)
      const scores = rankByMeaning(vecs.slice(0, queries.length), vecs.slice(queries.length))
      let list = ps.map((passage, i) => ({ passage, score: scores[i] }))
      if (mode === 'codigo' && fromCode) list = list.filter((f) => !coveredByCode(p, f.passage, fromCode))
      list.sort((a, b) => b.score - a.score)
      const name = p.codes[fromCode!]?.name
      setFound(mode === 'frase' ? { what: phrase.trim(), head: tr(`to “${phrase.trim()}”`, `a «${phrase.trim()}»`), list } : { what: tr(`similar to ${name}`, `parecido a ${name}`), head: tr(`to the quotes of ${name}`, `a las citas de ${name}`), list })
      setChosen(new Set())
      setShown(PAGE)
      if (mode === 'codigo' && fromCode && !code) setCode({ id: fromCode })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const apply = () => {
    if (!code || !found) return
    const spans = found.list.filter((f) => chosen.has(key(f.passage))).map((f) => f.passage)
    const cmd = cmdAutoCode(p, { userId: edit.userId }, spans, code.id, found.what, code.newCode)
    if (!cmd) return
    edit.run({ ...cmd, label: tr(`${cmd.label} (by meaning, AI on this computer)`, `${cmd.label} (por significado, IA de este computador)`) })
    if (code.newCode) setCode({ id: code.id })
    setDone({ n: cmd.created + cmd.added, codeId: code.id })
    setChosen(new Set())
  }

  const visible = found?.list.slice(0, shown) ?? []
  const best = found?.list[0]?.score ?? 1
  const floor = found?.list[Math.min(found.list.length - 1, 199)]?.score ?? 0
  const codeName = code ? (code.newCode?.name ?? p.codes[code.id]?.name) : undefined
  const canSearch = !busy && (mode === 'frase' ? phrase.trim().length >= 3 : !!fromCode)

  return (
    <div className="analysis-pane autocode meaning">
      <section className="filters">
        <div className="filter-row">
          <span className="filter-label">{tr('Search', 'Buscar')}</span>
          <div className="seg" role="radiogroup" aria-label={tr('What to search for', 'Qué buscar')}>
            {(
              [
                ['frase', tr('What a phrase says', 'Lo que dice una frase')],
                ['codigo', tr('Similar to a code', 'Parecido a un código')],
              ] as const
            ).map(([m, label]) => (
              <button key={m} className={`ghost small${mode === m ? ' on' : ''}`} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {mode === 'frase' ? (
          <div className="search-wrap">
            <Search size={16} />
            <input
              className="search"
              autoFocus
              placeholder={tr("Describe the topic: e.g. “I can't get everything done during working hours”", 'Describe el tema: p. ej. «no alcanzo a hacer todo en el horario de trabajo»')}
              value={phrase}
              onChange={(e) => setPhrase(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && canSearch && void search()}
            />
          </div>
        ) : (
          <div className="filter-row">
            <span className="filter-label">{tr('Code', 'Código')}</span>
            <div className="auto-code-pick">
              <button className="ghost" onClick={() => setPicking(picking === 'from' ? null : 'from')}>
                {fromCode ? (
                  <>
                    <span className="dot" style={{ ['--c' as string]: codeColor(p.codes[fromCode]) }} /> {p.codes[fromCode]?.name}
                    <span className="muted small"> · {plural(codeQuotes(fromCode).length, tr('quote', 'cita'))}</span>
                  </>
                ) : (
                  <>
                    <Tag size={14} /> {tr('Choose code…', 'Elegir código…')}
                  </>
                )}
              </button>
              {picking === 'from' && (
                <div className="auto-picker">
                  <CodePicker
                    p={p}
                    placeholder={tr('Find code…', 'Buscar código…')}
                    onPick={(id) => {
                      setFromCode(id)
                      setPicking(null)
                    }}
                    onClose={() => setPicking(null)}
                  />
                </div>
              )}
            </div>
          </div>
        )}
        <div className="filter-row">
          <span className="filter-label">{tr('Passages', 'Fragmentos')}</span>
          <div className="chips">
            <div className="seg" role="radiogroup" aria-label={tr('Which passage to compare', 'Qué fragmento comparar')}>
              {(
                [
                  ['parrafo', tr('Paragraphs', 'Párrafos')],
                  ['oracion', tr('Sentences', 'Oraciones')],
                ] as const
              ).map(([u, label]) => (
                <button key={u} className={`ghost small${unit === u ? ' on' : ''}`} role="radio" aria-checked={unit === u} onClick={() => setUnit(u)}>
                  {label}
                </button>
              ))}
            </div>
            <DocScope p={p} value={scope} onChange={setScope} />
            <label className="toggle" title={tr('Skips paragraphs that start with “Q:”, “I:” or “Interviewer:”', 'Omite los párrafos que empiezan con «P:», «E:» o «Entrevistador/a:»')}>
              <input type="checkbox" checked={skipQuestions} onChange={(e) => setSkipQuestions(e.target.checked)} /> {tr('skip the questions', 'sin las preguntas')}
            </label>
            <button className="primary small" disabled={!canSearch} onClick={() => void search()}>
              {tr('Search', 'Buscar')}
            </button>
          </div>
        </div>
        <p className="muted small hint-line">
          {tr(
            <>
              Runs on this computer: the text does not leave it. It sorts the passages from most to least similar; it does not decide for you. In a real project, the
              hidden quote of a code was among the first 20 paragraphs about 5 times more often than by chance: review each one before coding it.
            </>,
            <>
              Corre en este computador: el texto no sale de aquí. Ordena los fragmentos de más a menos parecido; no decide por ti. En un proyecto real, la cita escondida de un código
              quedó entre los 20 primeros párrafos unas 5 veces más seguido que al azar: revisa cada uno antes de codificarlo.
            </>,
          )}
        </p>
      </section>

      {busy && (
        <p className="muted small meaning-busy">
          {busy !== 'start' && busy.phase === 'download'
            ? tr(`Preparing the search… ${Math.round((100 * busy.loaded) / Math.max(1, busy.total))}%`, `Preparando la búsqueda… ${Math.round((100 * busy.loaded) / Math.max(1, busy.total))}%`)
            : busy !== 'start' && busy.phase === 'vectors'
              ? tr(`Reading the passages… ${busy.done.toLocaleString(locale)} of ${busy.total.toLocaleString(locale)} (next time it will be instant)`, `Leyendo los fragmentos… ${busy.done.toLocaleString(locale)} de ${busy.total.toLocaleString(locale)} (la próxima vez será inmediato)`)
              : tr('Comparing…', 'Comparando…')}
        </p>
      )}
      {error && (
        <p className="warn-text small" title={error}>
          {tr('Could not search by meaning right now (no internet?). Try again in a while.', 'No se pudo buscar por significado ahora (¿sin internet?). Vuelve a intentarlo en un rato.')}
        </p>
      )}

      {done && (
        <div className="ok-box row-box">
          <Check size={16} />
          <span>
            {tr(
              <>
                Done: {plural(done.n, 'passage')} coded with <strong>{p.codes[done.codeId]?.name}</strong>. Undo with <kbd>{MOD}Z</kbd>.
              </>,
              <>
                Listo: {plural(done.n, 'fragmento')} {done.n === 1 ? 'codificado' : 'codificados'} con <strong>{p.codes[done.codeId]?.name}</strong>. Se deshace
                con <kbd>{MOD}Z</kbd>.
              </>,
            )}
          </span>
          <span className="spacer" />
          <button className="ghost small" onClick={() => go({ tab: 'codigos', codeId: done.codeId })}>
            <Tag size={13} /> {tr('See the code', 'Ver el código')}
          </button>
        </div>
      )}

      {found && (
        <div className="results-head">
          <strong>{found.list.length.toLocaleString(locale)}</strong>
          <span className="muted">{tr('passages sorted by similarity', 'fragmentos ordenados por parecido')} {found.head}</span>
          <span className="spacer" />
          <button className="ghost small" onClick={() => setChosen(new Set(found.list.slice(0, 10).map((f) => key(f.passage))))}>
            {tr('Check the first 10', 'Marcar los 10 primeros')}
          </button>
          {chosen.size > 0 && (
            <button className="ghost small" onClick={() => setChosen(new Set())}>
              {tr('Uncheck', 'Desmarcar')}
            </button>
          )}
        </div>
      )}
      {found && !found.list.length && <p className="empty small-empty">{tr('There are no text passages to search.', 'No hay fragmentos de texto donde buscar.')}</p>}

      {visible.length > 0 && (
        <ul className="auto-list meaning-list">
          {visible.map((f) => {
            const k = key(f.passage)
            const checked = chosen.has(k)
            const pct = Math.max(0.04, Math.min(1, (f.score - floor) / Math.max(1e-6, best - floor)))
            return (
              <li key={k} className={`auto-hit${checked ? '' : ' off'}`}>
                <label>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setChosen((s) => {
                        const n = new Set(s)
                        if (n.has(k)) n.delete(k)
                        else n.add(k)
                        return n
                      })
                    }
                  />
                  <span className="auto-text">
                    <span className="meaning-src">{p.sources[f.passage.sourceId]?.name}</span>
                    {f.passage.text}
                  </span>
                </label>
                <span className="meaning-score" title={tr(`Similarity (cosine): ${f.score.toFixed(3)}`, `Parecido (coseno): ${f.score.toFixed(3)}`)}>
                  <span style={{ width: `${Math.round(pct * 100)}%` }} />
                </span>
                <button className="icon-btn" title={tr('See in the document', 'Ver en el documento')} onClick={() => go({ tab: 'documentos', sourceId: f.passage.sourceId })}>
                  <ExternalLink size={14} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {found && found.list.length > shown && (
        <button className="ghost" onClick={() => setShown(shown + PAGE)}>
          {tr(<>Show {Math.min(PAGE, found.list.length - shown)} more</>, <>Mostrar {Math.min(PAGE, found.list.length - shown)} más</>)}
        </button>
      )}

      {found && found.list.length > 0 && (
        <div className="auto-bar">
          <Brain size={16} className="auto-bar-icon" />
          <span>
            <strong>{chosen.size.toLocaleString(locale)}</strong> {chosen.size === 1 ? tr('passage checked', 'fragmento marcado') : tr('passages checked', 'fragmentos marcados')}
          </span>
          <span className="spacer" />
          <div className="auto-code-pick">
            <button className="ghost" onClick={() => setPicking(picking === 'target' ? null : 'target')}>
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
            {picking === 'target' && (
              <div className="auto-picker">
                <CodePicker
                  p={p}
                  placeholder={tr('Find or create the code…', 'Buscar o crear el código…')}
                  onPick={(id) => {
                    setCode({ id })
                    setPicking(null)
                  }}
                  onCreate={(name) => {
                    const c = makeCode(name, undefined, nextColor(p))
                    setCode({ id: c.id, newCode: c })
                    setPicking(null)
                  }}
                  onClose={() => setPicking(null)}
                />
              </div>
            )}
          </div>
          <button className="primary" disabled={!code || !chosen.size} onClick={apply}>
            {tr(<>Code {chosen.size.toLocaleString(locale)}</>, <>Codificar {chosen.size.toLocaleString(locale)}</>)}
          </button>
        </div>
      )}
    </div>
  )
}
