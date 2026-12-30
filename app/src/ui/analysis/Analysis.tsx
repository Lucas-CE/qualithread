// Analysis tab: sidebar with the views grouped by purpose (explore, compare, code in bulk, output) and the
// chosen view on the right.

import { Brain, FileText, Grid3x3, History, Search, Sparkles, Table2, UsersRound, WholeWord, type LucideIcon } from 'lucide-react'
import { onePerPassage } from '../../analysis/passages.ts'
import type { QuoteFilter } from '../../analysis/query.ts'
import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'
import { ANALYSIS_VIEWS, type AnalysisView, type Go } from '../nav.ts'
import type { Edit } from '../edit.tsx'
import { AgreementView } from './AgreementView.tsx'
import { AutoCodeView } from './AutoCodeView.tsx'
import { CodeTableView } from './CodeTableView.tsx'
import { CoocView } from './CoocView.tsx'
import { HistoryView, type HistoryLoader } from './HistoryView.tsx'
import { MeaningView } from './MeaningView.tsx'
import { QuoteSearch } from './QuoteSearch.tsx'
import { Reports } from './Reports.tsx'
import { WordsView } from './WordsView.tsx'
import './analysis.css'

const ICONS: Record<AnalysisView, LucideIcon> = {
  citas: Search,
  autocodificar: Sparkles,
  significado: Brain,
  palabras: WholeWord,
  tabla: Table2,
  coocurrencia: Grid3x3,
  acuerdo: UsersRound,
  informes: FileText,
  historial: History,
}

/** The views, grouped by what the person wants to do. */
const GROUPS: { label: string; views: AnalysisView[] }[] = [
  { label: tr('Explore', 'Explorar'), views: ['citas', 'significado', 'palabras'] },
  { label: tr('Compare', 'Comparar'), views: ['tabla', 'coocurrencia', 'acuerdo'] },
  { label: tr('Code in bulk', 'Codificar en lote'), views: ['autocodificar'] },
  { label: tr('Output', 'Salida'), views: ['informes', 'historial'] },
]
const VIEW = Object.fromEntries(ANALYSIS_VIEWS.map((v) => [v.id, { ...v, icon: ICONS[v.id] }])) as Record<
  AnalysisView,
  (typeof ANALYSIS_VIEWS)[number] & { icon: LucideIcon }
>

export function Analysis({
  p,
  go,
  edit,
  view = 'citas',
  filter,
  term,
  history,
  storeFile,
}: {
  p: Project
  go: Go
  edit: Edit
  view?: AnalysisView
  filter?: QuoteFilter
  term?: string
  history: HistoryLoader
  /** saves a file next to the project (for documents that arrive when bringing in another coder's work) */
  storeFile?: (name: string, bytes: Uint8Array) => Promise<string>
}) {
  const current = VIEW[view]
  return (
    <div className="analysis-shell">
      <aside className="sidebar analysis-side">
        {/* “subtabs” is kept as a stable name for the test scripts */}
        <nav className="analysis-nav subtabs" aria-label={tr('Analysis views', 'Vistas de análisis')}>
          {GROUPS.map((g) => (
            <div key={g.label} className="analysis-group" role="group" aria-label={g.label}>
              <p className="analysis-group-label">{g.label}</p>
              <ul className="list">
                {g.views.map((id) => {
                  const v = VIEW[id]
                  return (
                    <li key={id}>
                      <button
                        className={view === id ? 'on' : ''}
                        aria-current={view === id ? 'page' : undefined}
                        title={`${v.label}: ${v.hint}`}
                        onClick={() => go({ tab: 'analisis', view: id })}
                      >
                        <v.icon className="ico" size={15} />
                        <span className="label">{v.label}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
      <div className="analysis-main" key={view}>
        <div className="analysis">
          <header className="analysis-head">
            <h1>{current.label}</h1>
            <p>{current.hint}</p>
          </header>
          {view === 'citas' && <QuoteSearch key={JSON.stringify(filter ?? {})} p={onePerPassage(p)} go={go} initial={filter} />}
          {view === 'autocodificar' && <AutoCodeView key={term ?? ''} p={p} go={go} edit={edit} initialTerm={term} />}
          {view === 'significado' && <MeaningView p={p} go={go} edit={edit} />}
          {view === 'palabras' && <WordsView p={p} go={go} />}
          {view === 'tabla' && <CodeTableView p={onePerPassage(p)} go={go} />}
          {view === 'coocurrencia' && <CoocView p={onePerPassage(p)} go={go} />}
          {view === 'acuerdo' && <AgreementView p={p} go={go} edit={edit} storeFile={storeFile} />}
          {view === 'informes' && <Reports p={onePerPassage(p)} history={history} />}
          {view === 'historial' && <HistoryView p={p} load={history} />}
        </div>
      </div>
    </div>
  )
}
