import { Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { tr } from '../../i18n.ts'
import { embedTexts, SUGGEST_OFF, type EmbedProgress } from '../../ai/embed.ts'
import { examples, suggestCodes, type Suggestion } from '../../analysis/suggest.ts'
import type { Project } from '../../qdpx/model.ts'
import { codeColor } from '../helpers.ts'

/** A few coded quotes are needed so there is something to compare with. */
const MIN_EXAMPLES = 8

type State =
  | { kind: 'idle' }
  | { kind: 'loading'; progress?: EmbedProgress }
  | { kind: 'ready'; list: Suggestion[] }
  | { kind: 'error'; message: string }

/**
 * Code suggestions for the selected passage: compares it by meaning with the quotes already coded (a model that runs
 * on this computer) and proposes the codes of the most similar ones, with the quote that justifies it. On by default
 * (the model downloads by itself in the background); it can be turned off and on again.
 */
export function CodeSuggestions({ p, text, onPick }: { p: Project; text: string; onPick: (codeId: string, evidence: string) => void }) {
  const [on, setOn] = useState(() => localStorage.getItem(SUGGEST_OFF) !== '1')
  const ex = useMemo(() => examples(p), [p])
  const query = text.replace(/\s+/g, ' ').trim()
  const enough = ex.length >= MIN_EXAMPLES && query.length >= 3
  // The result is stored next to the passage it belongs to: if the passage changes, it goes back to “loading”.
  const [result, setResult] = useState<{ query: string; state: State }>({ query: '', state: { kind: 'idle' } })
  const state: State = result.query === query ? result.state : { kind: 'loading' }

  useEffect(() => {
    if (!on || !enough) return
    let live = true
    const setState = (st: State) => setResult({ query, state: st })
    embedTexts([query, ...ex.map((e) => e.text)], (progress) => live && setState({ kind: 'loading', progress }))
      .then(([q, ...vecs]) => {
        if (!live) return
        // If the passage is already a coded quote (same text), it does not vote for itself.
        const self = new Set(ex.filter((e) => e.text === query).map((e) => e.id))
        const items = ex.map((e, i) => ({ id: e.id, codeIds: e.codeIds, vec: vecs[i] }))
        setState({ kind: 'ready', list: suggestCodes(q, items, { excludeIds: self }) })
      })
      .catch((err: Error) => live && setState({ kind: 'error', message: err.message }))
    return () => {
      live = false
    }
  }, [on, enough, query, ex])

  if (!on) {
    return (
      <div className="suggest-row">
        <button
          className="ghost small"
          onClick={() => {
            localStorage.removeItem(SUGGEST_OFF)
            setOn(true)
          }}
          title={tr('Suggest codes based on similar quotes you have already coded', 'Proponer códigos según las citas parecidas que ya codificaste')}
        >
          <Sparkles size={13} />
          {tr('Suggest codes', 'Sugerir códigos')}
        </button>
      </div>
    )
  }

  const quoteText = (id: string) => ex.find((e) => e.id === id)?.text ?? ''
  return (
    <div className="suggest-row" aria-live="polite">
      <span className="suggest-label">
        <Sparkles size={12} />
        {tr('Suggested', 'Sugeridos')}
      </span>
      {!enough ? (
        <span className="muted small">{ex.length < MIN_EXAMPLES ? tr(`Code at least ${MIN_EXAMPLES} quotes to get suggestions.`, `Codifica al menos ${MIN_EXAMPLES} citas para recibir sugerencias.`) : tr('Select more text.', 'Selecciona más texto.')}</span>
      ) : state.kind === 'loading' ? (
        <span className="muted small">
          {state.progress?.phase === 'download'
            ? tr(`Preparing suggestions… ${Math.round((100 * state.progress.loaded) / Math.max(1, state.progress.total))}%`, `Preparando las sugerencias… ${Math.round((100 * state.progress.loaded) / Math.max(1, state.progress.total))}%`)
            : state.progress?.phase === 'vectors' && state.progress.total > 20
              ? tr(`Reading your quotes… ${state.progress.done} of ${state.progress.total}`, `Leyendo tus citas… ${state.progress.done} de ${state.progress.total}`)
              : tr('Comparing…', 'Comparando…')}
        </span>
      ) : state.kind === 'error' ? (
        <span className="warn-text small" title={state.message}>
          {tr('Suggestions are not available right now (no internet?).', 'Las sugerencias no están disponibles ahora (¿sin internet?).')}
        </span>
      ) : state.kind === 'ready' && state.list.length === 0 ? (
        <span className="muted small">{tr('No quote is similar enough.', 'Ninguna cita se parece lo suficiente.')}</span>
      ) : state.kind === 'ready' ? (
        state.list.map((s) => {
          const code = p.codes[s.codeId]
          if (!code) return null
          const why = quoteText(s.evidenceId)
          return (
            <button
              key={s.codeId}
              className="code-chip suggested"
              style={{ ['--c' as string]: codeColor(code) }}
              onClick={() => onPick(s.codeId, why)}
              title={tr(`Similar to: “${why.length > 160 ? `${why.slice(0, 160)}…` : why}”`, `Parecida a: «${why.length > 160 ? `${why.slice(0, 160)}…` : why}»`)}
            >
              {code.name}
            </button>
          )
        })
      ) : null}
      <button
        className="suggest-off"
        title={tr('Turn off suggestions', 'Apagar las sugerencias')}
        onClick={() => {
          localStorage.setItem(SUGGEST_OFF, '1')
          setOn(false)
        }}
      >
        {tr('Turn off', 'Apagar')}
      </button>
    </div>
  )
}
