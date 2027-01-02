// Navigation inside an open project: which tab and which object is being viewed.

import type { QuoteFilter } from '../analysis/query.ts'
import { tr } from '../i18n.ts'

export type AnalysisView = 'citas' | 'autocodificar' | 'significado' | 'palabras' | 'tabla' | 'coocurrencia' | 'acuerdo' | 'informes' | 'historial'

export type Nav =
  /** the research question, the smaller ones and what was believed before reading */
  | { tab: 'pregunta' }
  /** create: starts a new finding, for that smaller question if it is an id */
  | { tab: 'hallazgos'; findingId?: string; create?: string | true }
  /** part: section of the chapter to scroll to */
  | { tab: 'escribir'; part?: string }
  /** q: what is being searched for */
  | { tab: 'buscar'; q?: string }
  /** section: scrolls down to that part of the overview (e.g. the backups) */
  | { tab: 'resumen'; section?: 'copias' }
  /** at: passage of the text to show and point out (from the search) */
  | { tab: 'documentos'; sourceId?: string; selectionId?: string; add?: boolean; at?: { start: number; end: number; transcriptId?: string } }
  | { tab: 'codigos'; codeId?: string }
  | { tab: 'memos'; noteId?: string }
  | { tab: 'grupos'; setId?: string }
  | { tab: 'redes'; graphId?: string }
  /**
   * filter: opens the quote finder with that filter (e.g. from a table cell);
   * term: opens Auto-code searching for that term (e.g. from word frequency)
   */
  | { tab: 'analisis'; view?: AnalysisView; filter?: QuoteFilter; term?: string }
  /** "Coming from ATLAS.ti": table of equivalents; focus = id of the row to highlight */
  | { tab: 'equivalencias'; focus?: string }

export type Go = (nav: Nav) => void

/**
 * What the browser's history remembers of each screen, so Back and Forward move inside the app instead of leaving it,
 * and reloading comes back to the same place. The home screen has no state.
 */
export interface Visited {
  projectId: string
  nav: Nav
}

export function visited(): Visited | undefined {
  const s = typeof window === 'undefined' ? null : (window.history.state as { visited?: Visited } | null)
  return s?.visited
}

/** Same screen: only the marked quote or the scroll changes. It does not deserve a Back step of its own. */
export function sameScreen(a: Nav, b: Nav): boolean {
  const key = (n: Nav) => JSON.stringify({ ...n, selectionId: undefined, at: undefined, section: undefined, focus: undefined, q: undefined, part: undefined, create: undefined })
  return key(a) === key(b)
}

export function remember(v: Visited) {
  const prev = visited()
  const how = prev && prev.projectId === v.projectId && sameScreen(prev.nav, v.nav) ? 'replaceState' : 'pushState'
  window.history[how]({ visited: v }, '')
}

/** Name of each screen: the first four are the tabs in the bar; the rest are under “More”. */
export const TAB_LABEL: Record<Nav['tab'], string> = {
  pregunta: tr('Question', 'Pregunta'),
  documentos: tr('Read', 'Leer'),
  hallazgos: tr('Findings', 'Hallazgos'),
  escribir: tr('Write', 'Escribir'),
  buscar: tr('Search', 'Buscar'),
  resumen: tr('Project and copies', 'Proyecto y copias'),
  codigos: tr('Labels (codes)', 'Etiquetas (códigos)'),
  memos: 'Memos',
  grupos: tr('Groups', 'Grupos'),
  redes: tr('Networks', 'Redes'),
  analisis: tr('Analysis', 'Análisis'),
  equivalencias: tr('Coming from ATLAS.ti', 'Vengo de ATLAS.ti'),
}

/** The four steps of a study, in the order they are usually done (and everyone goes back and forth). */
export const MAIN_TABS = ['pregunta', 'documentos', 'hallazgos', 'escribir'] as const

/** Subtabs of Analysis, in order, with their name and explanation. */
export const ANALYSIS_VIEWS: { id: AnalysisView; label: string; hint: string }[] = [
  { id: 'citas', label: tr('Find quotes', 'Buscar citas'), hint: tr('Filter by code, document, group, variable or text', 'Filtra por código, documento, grupo, variable o texto') },
  { id: 'autocodificar', label: tr('Auto-code', 'Autocodificar'), hint: tr('Search for terms in all interviews and code each sentence or paragraph at once', 'Buscar términos en todas las entrevistas y codificar cada oración o párrafo de una vez') },
  {
    id: 'significado',
    label: tr('By meaning', 'Por significado'),
    hint: tr('Find passages about the same thing as a sentence or a code, even if they use other words (AI on this computer)', 'Encontrar fragmentos que hablan de lo mismo que una frase o que un código, aunque usen otras palabras (IA en este computador)'),
  },
  { id: 'palabras', label: tr('Words', 'Palabras'), hint: tr('Which words are repeated most (cloud and table)', 'Qué palabras se repiten más (nube y tabla)') },
  { id: 'tabla', label: tr('Codes × documents', 'Códigos × documentos'), hint: tr('How many quotes of each code there are in each document, group or variable value', 'Cuántas citas de cada código hay en cada documento, grupo o valor de variable') },
  { id: 'coocurrencia', label: tr('Co-occurrence', 'Co-ocurrencia'), hint: tr('Which codes appear together', 'Qué códigos aparecen juntos') },
  { id: 'acuerdo', label: tr('Intercoder agreement', 'Acuerdo entre codificadores'), hint: tr("Bring in another coder's work and measure how much you agree (κ, Krippendorff's α)", 'Traer el trabajo de otro codificador y medir cuánto coinciden (κ, α de Krippendorff)') },
  { id: 'informes', label: tr('Reports', 'Informes'), hint: tr('Download the codebook, quotes, memos and log in Word or Excel', 'Descarga el libro de códigos, las citas, los memos y la bitácora en Word o Excel') },
  { id: 'historial', label: tr('History', 'Historial'), hint: tr('Every change with its date and time: how the analysis evolved', 'Cada cambio con fecha y hora: cómo evolucionó el análisis') },
]
