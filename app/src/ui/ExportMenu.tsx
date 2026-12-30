import { useEffect, useRef, useState } from 'react'
import { exportQdc, type ExportCheck } from '../qdpx/export.ts'
import type { Archive, Project } from '../qdpx/model.ts'
import type { Command } from '../store/ops.ts'
import { download, MIME } from './download.ts'
import { PseudonymizeDialog } from './PseudonymizeDialog.tsx'
import { downloadVerifiedQdpx } from './qdpxExport.ts'
import { plural } from './helpers.ts'
import { locale, tr } from '../i18n.ts'

type State =
  | { status: 'idle' }
  | { status: 'working'; message: string }
  | { status: 'done'; fileName: string; check?: ExportCheck; warnings: string[] }
  | { status: 'error'; message: string }

/** "Export" button: whole project (.qdpx, verified before downloading) or codebook (.qdc). */
export function ExportMenu({
  project,
  archive,
  beforeExport,
  onReports,
  run,
  onSaved,
  openSignal = 0,
}: {
  project: Project
  archive: Archive
  beforeExport: () => Promise<void>
  /** opens the reports section (Word, Excel) */
  onReports: () => void
  /** applies a command to the project (to pseudonymize right here) */
  run?: (cmd: Command) => void
  /** a complete, verified copy of the project was downloaded (it counts as a copy on disk) */
  onSaved?: () => void
  /** when it changes, the menu opens (e.g. from the ⌘K search) */
  openSignal?: number
}) {
  const [pseudo, setPseudo] = useState(false)
  const [open, setOpen] = useState(false)
  const [signal, setSignal] = useState(openSignal)
  if (signal !== openSignal) {
    setSignal(openSignal)
    setOpen(true)
  }
  const [state, setState] = useState<State>({ status: 'idle' })
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const doQdpx = async () => {
    try {
      const saved = await downloadVerifiedQdpx(project, archive, beforeExport, (message) => setState({ status: 'working', message }))
      setState({ status: 'done', ...saved })
      onSaved?.()
    } catch (e) {
      setState({ status: 'error', message: (e as Error).message })
    }
  }

  const doQdc = () => {
    const out = exportQdc(project)
    download(out.xml, out.fileName, MIME.xml)
    setState({ status: 'done', fileName: out.fileName, warnings: [] })
  }

  return (
    <div className="export" ref={ref}>
      <button className="ghost" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        {tr('Export', 'Exportar')}
      </button>
      {open && (
        <div className="export-panel">
          <button className="export-opt" onClick={doQdpx} disabled={state.status === 'working'}>
            <strong>{tr('Whole project (.qdpx)', 'Proyecto completo (.qdpx)')}</strong>
            <span className="muted small">{tr('Documents, quotes, codes, memos and groups, in the standard REFI-QDA format (.qdpx), the one ATLAS.ti, NVivo and MAXQDA import.', 'Documentos, citas, códigos, memos y grupos, en el formato estándar REFI-QDA (.qdpx), el que importan ATLAS.ti, NVivo y MAXQDA.')}</span>
          </button>
          <button className="export-opt" onClick={doQdc} disabled={state.status === 'working'}>
            <strong>{tr('Codebook only (.qdc)', 'Solo el libro de códigos (.qdc)')}</strong>
            <span className="muted small">{tr('The codes with their hierarchy, colors and definitions.', 'Los códigos con su jerarquía, colores y definiciones.')}</span>
          </button>
          {run && (
            <button
              className="export-opt"
              onClick={() => {
                setOpen(false)
                setPseudo(true)
              }}
            >
              <strong>{tr('Pseudonymized copy (.qdpx)…', 'Copia seudonimizada (.qdpx)…')}</strong>
              <span className="muted small">{tr('With the names of people and places replaced by pseudonyms, to share the data or submit it to an ethics committee.', 'Con los nombres de personas y lugares reemplazados por seudónimos, para compartir los datos o entregarlos a un comité de ética.')}</span>
            </button>
          )}
          <button
            className="export-opt"
            onClick={() => {
              setOpen(false)
              onReports()
            }}
          >
            <strong>{tr('Reports in Word or Excel →', 'Informes en Word o Excel →')}</strong>
            <span className="muted small">{tr('Codebook, quotes by code, tables of codes by document, co-occurrences and memos.', 'Libro de códigos, citas por código, tablas de códigos por documento, co-ocurrencias y memos.')}</span>
          </button>
          {state.status === 'working' && <p className="muted small export-msg">{state.message}</p>}
          {state.status === 'error' && <p className="error-box small export-msg">{state.message}</p>}
          {state.status === 'done' && (
            <div className="export-msg ok-box small">
              <strong>{tr('✓ Downloaded:', '✓ Descargado:')} {state.fileName}</strong>
              {state.check && (
                <span>
                  {tr(<>Verified: the file was read again and it matches: {plural(state.check.counts.documentos, 'document')},{' '}
                  {plural(state.check.counts.codigos, 'code')}, {plural(state.check.counts.memos, 'memo')} and{' '}
                  {plural(state.check.counts.citas, 'quote')}
                  {state.check.regionQuotes > 0 &&
                    ` (${state.check.textQuotes.toLocaleString(locale)} in text and ${state.check.regionQuotes.toLocaleString(locale)} in regions or audio/video)`}
                  , each one in its exact place.</>, <>Verificado: se volvió a leer el archivo y calzan {plural(state.check.counts.documentos, 'documento')},{' '}
                  {plural(state.check.counts.codigos, 'código')}, {plural(state.check.counts.memos, 'memo')} y{' '}
                  {plural(state.check.counts.citas, 'cita')}
                  {state.check.regionQuotes > 0 &&
                    ` (${state.check.textQuotes.toLocaleString(locale)} de texto y ${state.check.regionQuotes.toLocaleString(locale)} de regiones o audio/video)`}
                  , cada una en su lugar exacto.</>)}
                </span>
              )}
              {state.warnings.length > 0 && (
                <ul>
                  {state.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      {pseudo && run && <PseudonymizeDialog p={project} archive={archive} run={run} beforeExport={beforeExport} onClose={() => setPseudo(false)} />}
    </div>
  )
}
