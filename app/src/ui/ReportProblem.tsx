// "Report a problem": builds a text with technical data and the latest errors (with nothing from the project: no
// interviews, quotes, codes or document names) to copy and send to whoever helps with the app.
// Nothing is sent on its own.

import { Check, ClipboardCopy, Download, LifeBuoy, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { collectEnvironment, LOAD_ID, reportContext } from '../diagnostics/capture.ts'
import { clearEntries, markSeen } from '../diagnostics/errorLog.ts'
import { formatReport, projectCounts, type Environment } from '../diagnostics/report.ts'
import { projectSecrets } from '../diagnostics/scrub.ts'
import { download, MIME } from './download.ts'
import { closeReport, openReport, useErrorEntries, useReportOpen, useUnseenErrors } from './reportDialog.ts'
import { tr } from '../i18n.ts'

/** Goes once, outside the error screen: this way a problem can be reported even if the app has failed. */
export function ReportHost() {
  return useReportOpen() ? <ReportDialog onClose={closeReport} /> : null
}

/** Project bar button; a discreet dot if there were errors since the last report. */
export function ReportButton() {
  const unseen = useUnseenErrors()
  return (
    <button
      className={`icon-btn report-btn${unseen ? ' has-dot' : ''}`}
      onClick={openReport}
      title={unseen ? tr('Report a problem · there was an error recently', 'Reportar un problema · hubo un error hace poco') : tr('Report a problem', 'Reportar un problema')}
      aria-label={tr('Report a problem', 'Reportar un problema')}
    >
      <LifeBuoy size={16} />
    </button>
  )
}

/** Discreet link for the home footer. */
export function ReportLink() {
  const unseen = useUnseenErrors()
  return (
    <button className={`link-btn report-link${unseen ? ' has-dot' : ''}`} onClick={openReport}>
      <LifeBuoy size={14} /> {tr('Something not working? Report a problem', '¿Algo no funciona? Reportar un problema')}
    </button>
  )
}

type CopyState = { kind: 'idle' } | { kind: 'copied' } | { kind: 'downloaded'; fileName: string } | { kind: 'error'; message: string }

function ReportDialog({ onClose }: { onClose: () => void }) {
  const [env, setEnv] = useState<Environment>()
  const [note, setNote] = useState('')
  const [state, setState] = useState<CopyState>({ kind: 'idle' })
  const entries = useErrorEntries()
  const ctx = useMemo(() => reportContext(), [])
  const noteRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let stop = false
    void collectEnvironment().then((e) => !stop && setEnv(e))
    noteRef.current?.focus()
    return () => {
      stop = true
    }
  }, [])

  const text = useMemo(
    () =>
      env &&
      formatReport({
        env,
        screen: ctx.screen,
        counts: ctx.project && projectCounts(ctx.project),
        note,
        entries,
        load: LOAD_ID,
        secrets: ctx.project && projectSecrets(ctx.project),
        origin: location.origin,
      }),
    [env, ctx, note, entries],
  )

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text)
    } catch {
      // No clipboard permission: the old method, with a hidden text box.
      const area = document.createElement('textarea')
      area.value = text
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      area.remove()
      if (!ok) {
        setState({ kind: 'error', message: tr('Could not copy. Use “Download .txt” and send the file.', 'No se pudo copiar. Usa «Descargar .txt» y manda el archivo.') })
        return
      }
    }
    markSeen()
    setState({ kind: 'copied' })
  }

  const save = () => {
    if (!text) return
    const d = new Date()
    const two = (n: number) => String(n).padStart(2, '0')
    const fileName = `${tr('problem-report', 'reporte-problema')}-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.txt`
    download(text, fileName, MIME.txt)
    markSeen()
    setState({ kind: 'downloaded', fileName })
  }

  const errors = entries.length
  return (
    <div className="palette-backdrop" onMouseDown={onClose} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="palette report-dialog" role="dialog" aria-label={tr('Report a problem', 'Reportar un problema')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="pseudo-head">
          <LifeBuoy size={18} />
          <h2>{tr('Report a problem', 'Reportar un problema')}</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label={tr('Close', 'Cerrar')}>
            <X size={16} />
          </button>
        </header>
        <div className="report-body">
          <p className="muted small">
            {tr('Builds a text so that whoever helps you with the app understands what happened.', 'Arma un texto para que quien te ayuda con la app entienda qué pasó.')} <strong>{tr('Nothing is sent on its own', 'No se envía nada solo')}</strong>{tr(': you copy it and send it yourself. It does not include your interviews, quotes, codes, memos or document names; only technical data, how many things the project has and', ': lo copias y lo mandas tú. No incluye tus entrevistas, citas, códigos, memos ni nombres de documentos; solo datos técnicos, cuántas cosas tiene el proyecto y')} {errors ? (errors === 1 ? tr('the recorded error', 'el error registrado') : tr(`the ${errors} recorded errors`, `los ${errors} errores registrados`)) : tr('the errors (none were recorded)', 'los errores (no se registró ninguno)')}.
          </p>
          <label className="report-note">
            <span>{tr('What were you doing? (optional)', '¿Qué estabas haciendo? (opcional)')}</span>
            <textarea
              ref={noteRef}
              rows={3}
              value={note}
              placeholder={tr('For example: I was coding an interview and when I pressed Enter the screen went blank.', 'Por ejemplo: estaba codificando una entrevista y al apretar Enter la pantalla quedó en blanco.')}
              onChange={(e) => {
                setNote(e.target.value)
                setState({ kind: 'idle' })
              }}
            />
          </label>
          <details className="report-preview">
            <summary>{tr('See exactly what will be copied', 'Ver exactamente lo que se va a copiar')}</summary>
            <pre>{text ?? tr('Gathering the data…', 'Reuniendo los datos…')}</pre>
          </details>
        </div>
        <footer className="pseudo-foot">
          <div className="pseudo-actions">
            <button className="primary small" disabled={!text} onClick={() => void copy()}>
              <ClipboardCopy size={14} /> {tr('Copy', 'Copiar')}
            </button>
            <button className="ghost small" disabled={!text} onClick={save}>
              <Download size={14} /> {tr('Download .txt', 'Descargar .txt')}
            </button>
            <span className="spacer" />
            {errors > 0 && (
              <button className="ghost small" onClick={clearEntries} title={tr('Forget the errors recorded on this computer (for example, after they were fixed)', 'Olvidar los errores registrados en este computador (por ejemplo, después de que se arregló)')}>
                {tr('Clear recorded errors', 'Borrar errores registrados')}
              </button>
            )}
          </div>
          {state.kind === 'copied' && (
            <p className="ok-box small" role="status">
              <span>
                <Check size={14} /> {tr('Copied: paste it into WhatsApp or an email to whoever helps you with the app.', 'Copiado: pégalo en WhatsApp o en un correo a quien te ayuda con la app.')}
              </span>
            </p>
          )}
          {state.kind === 'downloaded' && (
            <p className="ok-box small" role="status">
              <span>
                {tr(<><Check size={14} /> Downloaded “{state.fileName}”: attach it in WhatsApp or an email to whoever helps you with the app.</>, <><Check size={14} /> Descargado «{state.fileName}»: adjúntalo en WhatsApp o en un correo a quien te ayuda con la app.</>)}
              </span>
            </p>
          )}
          {state.kind === 'error' && <p className="error-box small">{state.message}</p>}
        </footer>
      </div>
    </div>
  )
}
