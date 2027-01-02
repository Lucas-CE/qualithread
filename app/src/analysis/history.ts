// Analysis log: every saved change, with its date and time, to show how the codes and relations evolved
// (methods appendix, thesis defense). It comes from the record the database keeps with each change
// (event_log table); here it is only classified and turned into a report.

import { locale, tr } from '../i18n.ts'
import type { Block, Sheet } from './office.ts'

export interface HistoryEntry {
  seq: number
  at: Date
  label: string
}

export type HistoryKind = 'hallazgos' | 'codigos' | 'codificacion' | 'relaciones' | 'memos' | 'documentos' | 'grupos' | 'proyecto'

export const HISTORY_KINDS: { id: HistoryKind; label: string }[] = [
  { id: 'hallazgos', label: tr('Question and findings', 'Pregunta y hallazgos') },
  { id: 'codigos', label: tr('Codebook', 'Libro de códigos') },
  { id: 'codificacion', label: tr('Coding', 'Codificación') },
  { id: 'relaciones', label: tr('Networks and relations', 'Redes y relaciones') },
  { id: 'memos', label: 'Memos' },
  { id: 'documentos', label: tr('Documents and quotes', 'Documentos y citas') },
  { id: 'grupos', label: tr('Groups and variables', 'Grupos y variables') },
  { id: 'proyecto', label: tr('Project', 'Proyecto') },
]

// The labels are saved with the project, so the history of one project can have some in each language.
const RULES: [RegExp, HistoryKind][] = [
  // The study: what is written by the person always goes after a colon.
  [/^(Research question|Smaller question|New finding|Edit finding|Delete finding|Take a phrase out of|Does not fit|Supports|Write|New part|Rename to|Delete): |^(Write down what I believe before reading|Reorder the chapter)$/, 'hallazgos'],
  [/^(Pregunta de investigación|Pregunta más chica|Nuevo hallazgo|Editar hallazgo|Borrar hallazgo|Sacar una frase de|No calza|Lo sostiene|Escribir|Nueva parte|Cambiar a|Borrar): |^(Anotar lo que creo antes de leer|Ordenar el capítulo)$/, 'hallazgos'],
  // The most specific first (their labels carry the text of a quote and could match more general rules).
  [/^(Link quotes|Reverse the link|Change the link|Remove the link)/, 'relaciones'],
  [/^(Vincular citas|Invertir el vínculo|Cambiar el vínculo|Quitar el vínculo)/, 'relaciones'],
  [/^(Load the transcript|Transcribe with AI|Rename the transcript|Remove the transcript|Correct the transcript|Correct the text of)/, 'documentos'],
  [/^(Cargar la transcripción|Transcribir con IA|Renombrar la transcripción|Quitar la transcripción|Corregir la transcripción|Corregir el texto de)/, 'documentos'],
  // Who codes (before "Add … to the network": the person's name could match that rule).
  [/^(Add|Rename|Delete) coder /, 'proyecto'],
  [/^(Agregar|Renombrar|Eliminar) codificador /, 'proyecto'],
  [/^(Pseudonymize|Seudonimizar) /, 'documentos'],
  [/^(Create code|Rename code|Edit the definition|Move (?!region “|segment “).* (inside|to the top level)|Change the color|Merge|Delete code)/, 'codigos'],
  [/^(Crear código|Renombrar código|Editar la definición|Mover .* (dentro de|al nivel superior)|Cambiar el color|Fusionar|Eliminar código)/, 'codigos'],
  [/^(Code |Auto-code|Remove .+ from “|Remove .+ from the quote|Create free quote|Mark a phrase|Remove the mark|Bring in the work of)/, 'codificacion'],
  [/^(Codificar|Autocodificar|Quitar .+ de «|Quitar .+ de la cita|Crear cita libre|Marcar una frase|Quitar la marca|Traer el trabajo de)/, 'codificacion'],
  [/^(Relate|Delete the relation|Delete the arrow|Rename relation|Change the direction|Reverse the relation|Create network|Rename network|Delete network|Add .* to the network|Remove .* from the network|Move in the network|Arrange the network)/, 'relaciones'],
  [/^(Relacionar|Borrar la relación|Borrar la flecha|Renombrar relación|Cambiar el sentido|Invertir la relación|Crear red|Renombrar red|Eliminar red|Agregar .* a la red|Quitar .* de la red|Mover en la red|Ordenar la red)/, 'relaciones'],
  [/^((Create|Edit|Delete) memo|(Crear|Editar|Eliminar) memo)/, 'memos'],
  [/^(Import the project|Open a copy of the project|Create the project|Rename project|Edit the project description)/, 'proyecto'],
  [/^(Importar el proyecto|Abrir una copia del proyecto|Crear el proyecto|Renombrar proyecto|Editar descripción del proyecto)/, 'proyecto'],
  [/^(Add document|Add \d+ documents|Edit document|Delete document|Delete quote|Comment on the quote|Rename the quote|(Move|Adjust) (region|segment))/, 'documentos'],
  [/^(Agregar documento|Agregar \d+ documentos|Editar documento|Eliminar documento|Eliminar cita|Comentar la cita|Renombrar la cita|Mover región|Ajustar región|Mover tramo|Ajustar tramo)/, 'documentos'],
  [/^((Create|Edit|Delete) (group|variable)|Add to group|Remove from group|Set )/, 'grupos'],
  [/^(Crear grupo|Editar grupo|Agregar al grupo|Quitar del grupo|Eliminar grupo|Crear variable|Editar variable|Eliminar variable|Asignar )/, 'grupos'],
]

const undoneLabel = (undo: 'deshacer' | 'rehacer') => (undo === 'deshacer' ? tr('undone', 'deshecho') : tr('redone', 'rehecho'))

/** Whether it was an undo or a redo, and the change itself. */
export function splitUndo(label: string): { undo?: 'deshacer' | 'rehacer'; base: string } {
  const m = /^(Deshacer|Rehacer|Undo|Redo): (.*)$/s.exec(label)
  return m ? { undo: m[1] === 'Deshacer' || m[1] === 'Undo' ? 'deshacer' : 'rehacer', base: m[2] } : { base: label }
}

export function historyKind(label: string): HistoryKind {
  const { base } = splitUndo(label)
  for (const [re, kind] of RULES) if (re.test(base)) return kind
  return 'proyecto'
}

export interface HistoryFilter {
  kinds?: HistoryKind[]
  text?: string
  /** include the "Undo:" and "Redo:" entries (yes by default: they are part of the trail) */
  withUndo?: boolean
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function filterHistory(entries: HistoryEntry[], f: HistoryFilter): HistoryEntry[] {
  const t = f.text?.trim() ? fold(f.text.trim()) : ''
  return entries.filter(
    (e) =>
      (!f.kinds?.length || f.kinds.includes(historyKind(e.label))) &&
      (f.withUndo !== false || !splitUndo(e.label).undo) &&
      (!t || fold(e.label).includes(t)),
  )
}

const day = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const time = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Groups by day (in the order of the list given, without reordering). */
export function byDay(entries: HistoryEntry[]): { day: string; key: string; entries: HistoryEntry[] }[] {
  const out: { day: string; key: string; entries: HistoryEntry[] }[] = []
  for (const e of entries) {
    const key = isoDay(e.at)
    const last = out[out.length - 1]
    if (last?.key === key) last.entries.push(e)
    else out.push({ key, day: day(e.at), entries: [e] })
  }
  return out
}

export function historySheet(entries: HistoryEntry[]): Sheet {
  const rows: Sheet['rows'] = [[tr('Date', 'Fecha'), tr('Time', 'Hora'), tr('Type', 'Tipo'), tr('Change', 'Cambio'), tr('Undone/redone', 'Deshecho/rehecho')]]
  for (const e of entries) {
    const { undo, base } = splitUndo(e.label)
    rows.push([isoDay(e.at), time(e.at), HISTORY_KINDS.find((k) => k.id === historyKind(e.label))?.label ?? '', base, undo ? undoneLabel(undo) : ''])
  }
  return { name: tr('Analysis log', 'Bitácora'), rows, widths: [12, 8, 22, 80, 16] }
}

export function historyDoc(projectName: string, entries: HistoryEntry[], subtitle?: string): Block[] {
  const out: Block[] = [
    { t: 'title', text: `${tr('Analysis log', 'Bitácora del análisis')} — ${projectName}` },
    {
      t: 'meta',
      text: [
        tr(`${entries.length} ${entries.length === 1 ? 'change' : 'changes'}`, `${entries.length} cambio${entries.length === 1 ? '' : 's'}`),
        entries.length
          ? tr(`from ${isoDay(entries[0].at)} to ${isoDay(entries[entries.length - 1].at)}`, `del ${isoDay(entries[0].at)} al ${isoDay(entries[entries.length - 1].at)}`)
          : '',
        subtitle ?? '',
        tr(`generated on ${new Date().toLocaleDateString(locale)}`, `generada el ${new Date().toLocaleDateString(locale)}`),
      ]
        .filter(Boolean)
        .join(' · '),
    },
    {
      t: 'p',
      text: tr(
        'Automatic record of every change made in the project (creating, renaming, merging or defining codes; coding; relating), in the order it happened. Undone changes are noted as such.',
        'Registro automático de cada cambio hecho en el proyecto (crear, renombrar, fusionar o definir códigos; codificar; relacionar), en el orden en que ocurrió. Los cambios deshechos quedan anotados como tales.',
      ),
    },
  ]
  for (const d of byDay(entries)) {
    out.push({ t: 'h2', text: d.day.charAt(0).toUpperCase() + d.day.slice(1) })
    out.push({
      t: 'table',
      rows: [
        [tr('Time', 'Hora'), tr('Change', 'Cambio')],
        ...d.entries.map((e) => {
          const { undo, base } = splitUndo(e.label)
          return [time(e.at), undo ? `${base} (${undoneLabel(undo)})` : base]
        }),
      ],
    })
  }
  return out
}
