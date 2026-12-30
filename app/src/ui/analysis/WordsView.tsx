// Words: word frequency in the interviews (or in the quotes of a code), as a cloud and a table.
// Clicking a word takes it to Auto-code; the ones that add nothing can be hidden.

import { EyeOff, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { reportFileName } from '../../analysis/reports.ts'
import { wordFrequencies } from '../../analysis/words.ts'
import { codeTree } from '../../analysis/query.ts'
import { locale, tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadXlsx } from '../download.ts'
import type { Go } from '../nav.ts'
import { DocScope } from './DocScope.tsx'
import { scopeSources } from './scope.ts'

const CLOUD = 70
const TABLE = 150

export function WordsView({ p, go }: { p: Project; go: Go }) {
  const [scope, setScope] = useState('')
  const [codeId, setCodeId] = useState('')
  const [minLength, setMinLength] = useState(4)
  const [hidden, setHidden] = useState<string[]>([])
  const sourceIds = useMemo(() => scopeSources(p, scope), [p, scope])
  const words = useMemo(
    () => wordFrequencies(p, { sourceIds, codeIds: codeId ? [codeId] : undefined, minLength, exclude: hidden }),
    [p, sourceIds, codeId, minLength, hidden],
  )
  const top = words.slice(0, CLOUD)
  const max = words[0]?.n ?? 1
  const min = top[top.length - 1]?.n ?? 1
  // Cloud in alphabetical order (easier to scan); size by frequency (square root, so 2 words do not dominate it).
  const cloud = [...top].sort((a, b) => a.word.localeCompare(b.word, locale))
  const size = (n: number) => (max === min ? 1.4 : 0.85 + 1.9 * Math.sqrt((n - min) / (max - min)))
  const hide = (w: string) => setHidden((h) => [...h, w])
  const total = words.reduce((s, w) => s + w.n, 0)

  return (
    <div className="analysis-pane words">
      <section className="filters">
        <div className="filter-row">
          <span className="filter-label">{tr('Documents', 'Documentos')}</span>
          <div className="chips">
            <DocScope p={p} value={scope} onChange={setScope} />
            <select value={codeId} onChange={(e) => setCodeId(e.target.value)} aria-label={tr('Count in', 'Contar en')}>
              <option value="">{tr('All the text', 'Todo el texto')}</option>
              {codeTree(p).map(({ code, depth }) => (
                <option key={code.id} value={code.id}>
                  {'  '.repeat(depth)}{tr('Only quotes of:', 'Solo citas de:')} {code.name}
                </option>
              ))}
            </select>
            <select value={minLength} onChange={(e) => setMinLength(Number(e.target.value))} aria-label={tr('Minimum length', 'Largo mínimo')}>
              {[3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}+ {tr('letters', 'letras')}
                </option>
              ))}
            </select>
          </div>
        </div>
        {hidden.length > 0 && (
          <div className="filter-row">
            <span className="filter-label">{tr('Hidden', 'Ocultas')}</span>
            <div className="chips">
              {hidden.map((w) => (
                <span key={w} className="chip">
                  {w}
                  <button className="chip-x" title={tr('Show again', 'Volver a mostrar')} onClick={() => setHidden((h) => h.filter((x) => x !== w))}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              <button className="linkish small" onClick={() => setHidden([])}>
                {tr('show all', 'mostrar todas')}
              </button>
            </div>
          </div>
        )}
        <p className="muted small hint-line">
          {tr('Leaves out articles, prepositions and filler words (“bueno”, “o sea”…) and ignores accents. Click a word to auto-code it.', 'Sin artículos, preposiciones ni muletillas («bueno», «o sea»…) y sin importar tildes. Clic en una palabra para autocodificarla.')}
        </p>
      </section>

      {!words.length ? (
        <p className="empty small-empty">{tr('There are no words to count with these filters.', 'No hay palabras que contar con estos filtros.')}</p>
      ) : (
        <>
          <section className="card cloud" aria-label={tr('Word cloud', 'Nube de palabras')}>
            {cloud.map((w) => (
              <button
                key={w.word}
                className="cloud-word"
                style={{ fontSize: `${size(w.n).toFixed(2)}rem`, ['--w' as string]: String(0.45 + 0.55 * ((w.n - min) / Math.max(1, max - min))) }}
                title={tr(`${w.n} ${w.n === 1 ? 'time' : 'times'} in ${w.docs} ${w.docs === 1 ? 'document' : 'documents'} · click to auto-code`, `${w.n} veces en ${w.docs} ${w.docs === 1 ? 'documento' : 'documentos'} · clic para autocodificar`)}
                onClick={() => go({ tab: 'analisis', view: 'autocodificar', term: w.word })}
              >
                {w.word}
              </button>
            ))}
          </section>

          <div className="results-head">
            <strong>{words.length.toLocaleString(locale)}</strong>
            <span className="muted">{tr(<>different words · {total.toLocaleString(locale)} in total</>, <>palabras distintas · {total.toLocaleString(locale)} en total</>)}</span>
            <span className="spacer" />
            <button
              className="ghost small"
              onClick={() =>
                downloadXlsx(
                  [{ name: tr('Words', 'Palabras'), rows: [[tr('Word', 'Palabra'), tr('Times', 'Veces'), tr('Documents', 'Documentos')], ...words.map((w) => [w.word, w.n, w.docs])], widths: [28, 10, 12] }],
                  reportFileName(p, tr('Word frequency', 'Frecuencia de palabras'), 'xlsx'),
                )
              }
            >
              Excel
            </button>
          </div>

          <div className="table-wrap words-table">
            <table className="matrix">
              <thead>
                <tr>
                  <th className="row-head">{tr('Word', 'Palabra')}</th>
                  <th>{tr('Times', 'Veces')}</th>
                  <th>{tr('Documents', 'Documentos')}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {words.slice(0, TABLE).map((w) => (
                  <tr key={w.word}>
                    <th className="row-head">
                      <span className="word-cell">
                        {w.word}
                        <span className="word-bar" style={{ width: `${(w.n / max) * 100}%` }} />
                      </span>
                    </th>
                    <td>{w.n.toLocaleString(locale)}</td>
                    <td>{w.docs}</td>
                    <td className="word-actions">
                      <button className="ghost small" onClick={() => go({ tab: 'analisis', view: 'autocodificar', term: w.word })} title={tr('Search for and code this word', 'Buscar y codificar esta palabra')}>
                        <Sparkles size={13} /> {tr('Auto-code', 'Autocodificar')}
                      </button>
                      <button className="icon-btn" onClick={() => hide(w.word)} title={tr('Hide this word', 'Ocultar esta palabra')}>
                        <EyeOff size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {words.length > TABLE && <p className="muted small">{tr(
            <>
              Showing the {TABLE} most frequent; the Excel file has all {words.length.toLocaleString(locale)}.
            </>,
            <>
              Se muestran las {TABLE} más frecuentes; el Excel trae las {words.length.toLocaleString(locale)}.
            </>,
          )}</p>}
        </>
      )}
    </div>
  )
}
