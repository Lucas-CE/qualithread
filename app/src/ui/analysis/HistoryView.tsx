// History: every change to the project with date and time (audit trail), which can be filtered and downloaded
// as a methods appendix. It answers "how did you get to these codes?".

import { useEffect, useMemo, useState } from 'react'
import { byDay, filterHistory, HISTORY_KINDS, historyDoc, historyKind, historySheet, splitUndo, time, type HistoryEntry, type HistoryKind } from '../../analysis/history.ts'
import { reportFileName } from '../../analysis/reports.ts'
import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { downloadDocx, downloadXlsx } from '../download.ts'

export type HistoryLoader = () => Promise<HistoryEntry[]>

function useHistory(p: Project, load: HistoryLoader): HistoryEntry[] | null {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null)
  useEffect(() => {
    let stop = false
    // Read again after each change (p changes), once it has been saved.
    void load().then((h) => {
      if (!stop) setEntries(h)
    })
    return () => {
      stop = true
    }
  }, [p, load])
  return entries
}

export function HistoryView({ p, load }: { p: Project; load: HistoryLoader }) {
  const entries = useHistory(p, load)
  const [kinds, setKinds] = useState<HistoryKind[]>([])
  const [text, setText] = useState('')
  const [withUndo, setWithUndo] = useState(true)
  const shown = useMemo(() => (entries ? filterHistory(entries, { kinds, text, withUndo }) : []), [entries, kinds, text, withUndo])
  const days = useMemo(() => byDay([...shown].reverse()), [shown])
  const counts = useMemo(() => {
    const c = new Map<HistoryKind, number>()
    for (const e of entries ?? []) c.set(historyKind(e.label), (c.get(historyKind(e.label)) ?? 0) + 1)
    return c
  }, [entries])

  const describe = [kinds.map((k) => HISTORY_KINDS.find((x) => x.id === k)?.label).join(', '), text.trim() ? tr(`with “${text.trim()}”`, `con «${text.trim()}»`) : '', withUndo ? '' : tr('without what was undone', 'sin lo deshecho')]
    .filter(Boolean)
    .join(' · ')
  const toggle = (k: HistoryKind) => setKinds((ks) => (ks.includes(k) ? ks.filter((x) => x !== k) : [...ks, k]))

  if (!entries) return <div className="muted">{tr('Loading the history…', 'Cargando el historial…')}</div>
  return (
    <div className="history analysis-pane">
      <p className="muted small">
        {tr(
          <>
            Every change is recorded here with its date and time, including what was undone. Use it to show how your codes and relations evolved (for example, in the
            methods appendix or in your defense).
          </>,
          <>
            Cada cambio queda anotado aquí con su fecha y hora, también lo que se deshizo. Sirve para mostrar cómo evolucionaron tus códigos y relaciones (por ejemplo,
            en el anexo metodológico o en la defensa).
          </>,
        )}
      </p>
      <div className="filters">
        <div className="chips">
          {HISTORY_KINDS.filter((k) => counts.get(k.id)).map((k) => (
            <button key={k.id} className={`chip toggle${kinds.includes(k.id) ? ' on' : ''}`} onClick={() => toggle(k.id)}>
              {k.label} <span className="n">{counts.get(k.id)}</span>
            </button>
          ))}
        </div>
        <input className="search" placeholder={tr('Search the history (e.g. the name of a code)…', 'Buscar en el historial (p. ej. el nombre de un código)…')} value={text} onChange={(e) => setText(e.target.value)} />
        <label className="small">
          <input type="checkbox" checked={withUndo} onChange={(e) => setWithUndo(e.target.checked)} /> {tr('include undone and redone changes', 'incluir lo deshecho y rehecho')}
        </label>
      </div>
      <div className="results-head">
        <span>
          {tr(
            <>
              <strong>{shown.length}</strong> of {entries.length} {entries.length === 1 ? 'change' : 'changes'}
            </>,
            <>
              <strong>{shown.length}</strong> de {entries.length} {entries.length === 1 ? 'cambio' : 'cambios'}
            </>,
          )}
        </span>
        <span className="spacer" />
        <span className="actions">
          <button className="ghost small" disabled={!shown.length} onClick={() => downloadDocx(historyDoc(p.name, shown, describe || undefined), reportFileName(p, tr('Analysis log', 'Bitácora del análisis'), 'docx'))}>
            Word
          </button>
          <button className="ghost small" disabled={!shown.length} onClick={() => downloadXlsx([historySheet(shown)], reportFileName(p, tr('Analysis log', 'Bitácora del análisis'), 'xlsx'))}>
            Excel
          </button>
        </span>
      </div>
      {!entries.length && <div className="empty">{tr('No changes yet: they will appear here as soon as you code, create codes or write memos.', 'Todavía no hay cambios: aparecerán aquí apenas codifiques, crees códigos o escribas memos.')}</div>}
      {days.map((d) => (
        <section key={d.key} className="history-day">
          <h3>{d.day.charAt(0).toUpperCase() + d.day.slice(1)}</h3>
          <ol>
            {d.entries.map((e) => {
              const { undo, base } = splitUndo(e.label)
              return (
                <li key={e.seq} className={undo ? 'undone' : ''}>
                  <span className="time">{time(e.at)}</span>
                  <span className={`kind k-${historyKind(e.label)}`}>{HISTORY_KINDS.find((k) => k.id === historyKind(e.label))?.label}</span>
                  <span className="what">
                    {undo && <em>{undo === 'deshacer' ? tr('Undone: ', 'Deshecho: ') : tr('Redone: ', 'Rehecho: ')}</em>}
                    {base}
                  </span>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </div>
  )
}
