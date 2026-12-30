// Pseudonymize: choose which names to replace and with what, and download a pseudonymized copy of the project
// (without touching this one) or apply it right here (with undo). Meant for sharing data or submitting it to an ethics committee.

import { Plus, ShieldCheck, X } from 'lucide-react'
import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { nameCandidates } from '../analysis/pseudo.ts'
import { exportQdpx, verifyExport } from '../qdpx/export.ts'
import type { Archive, Project } from '../qdpx/model.ts'
import type { Command } from '../store/ops.ts'
import { applyOps } from '../store/ops.ts'
import { cmdPseudonymize } from '../store/pseudo.ts'
import { download, MIME } from './download.ts'
import { plural } from './helpers.ts'
import { locale, tr } from '../i18n.ts'
import { MOD } from './keys.ts'

interface Row {
  term: string
  by: string
  on: boolean
  /** times it was seen as a name (for the suggested ones) */
  seen?: number
}

export function PseudonymizeDialog({
  p,
  archive,
  run,
  beforeExport,
  onClose,
}: {
  p: Project
  archive: Archive
  run: (cmd: Command) => void
  beforeExport: () => Promise<void>
  onClose: () => void
}) {
  const [rows, setRows] = useState<Row[]>(() => nameCandidates(p).map((c) => ({ term: c.term, by: '', on: false, seen: c.count })))
  const [extra, setExtra] = useState('')
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'working'; msg: string } | { kind: 'done'; msg: string } | { kind: 'error'; msg: string }>({ kind: 'idle' })
  const deferred = useDeferredValue(rows)
  const reps = useMemo(() => deferred.filter((r) => r.on && r.term.trim() && r.by.trim()).map((r) => ({ term: r.term, by: r.by })), [deferred])
  const cmd = useMemo(() => cmdPseudonymize(p, reps), [p, reps])
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  /** When a name without a pseudonym is checked, it gets the next "[Person N]" (in the order they are checked). */
  const nextPseudonym = (rs: Row[]) => `[${tr('Person', 'Persona')} ${1 + Math.max(0, ...rs.map((r) => Number(/^\[Persona? (\d+)\]$/.exec(r.by)?.[1] ?? 0)))}]`
  const toggle = (i: number, checked: boolean) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, on: checked, by: checked && !r.by.trim() ? nextPseudonym(rs) : r.by } : r)))

  const addExtra = () => {
    const term = extra.trim()
    if (!term) return
    setRows((rs) => [{ term, by: nextPseudonym(rs), on: true }, ...rs])
    setExtra('')
  }

  const downloadCopy = async () => {
    if (!cmd) return
    try {
      setState({ kind: 'working', msg: tr('Waiting for saving to finish…', 'Esperando que termine de guardarse…') })
      await beforeExport()
      setState({ kind: 'working', msg: tr('Building the pseudonymized copy…', 'Armando la copia seudonimizada…') })
      const copy = applyOps(p, cmd.do)
      // The original files of the documents that changed (PDF, audio, video) still have the names: they are left out.
      const changed = new Set(Object.keys(copy.sources).filter((id) => copy.sources[id] !== p.sources[id] && p.sources[id]?.mediaFile))
      const left = new Set([...changed].map((id) => p.sources[id].mediaFile?.zipEntry).filter((e): e is string => !!e))
      const safe: Archive = { has: (e) => !left.has(e) && archive.has(e), read: (e) => archive.read(e) }
      const out = await exportQdpx({ ...copy, name: tr(`${copy.name} (pseudonymized)`, `${copy.name} (seudonimizado)`) }, safe)
      const check = await verifyExport({ ...copy, name: tr(`${copy.name} (pseudonymized)`, `${copy.name} (seudonimizado)`) }, out.bytes)
      if (!check.ok) {
        setState({ kind: 'error', msg: tr(`Verification found differences, so it was not downloaded: ${check.problems.slice(0, 2).join(' ')}`, `La verificación encontró diferencias, así que no se descargó: ${check.problems.slice(0, 2).join(' ')}`) })
        return
      }
      const fileName = out.fileName
      download(out.bytes, fileName, MIME.zip)
      setState({
        kind: 'done',
        msg: tr(`Downloaded “${fileName}”, verified (${plural(check.counts.citas, 'quote')} in place). This project did not change.${left.size ? ` It leaves out ${left.size === 1 ? 'one original audio, video or PDF file that still has' : `${left.size} original audio, video or PDF files that still have`} the names.` : ''}`, `Descargada «${fileName}», verificada (${plural(check.counts.citas, 'cita')} en su lugar). Este proyecto no cambió.${left.size ? ` No incluye ${left.size === 1 ? 'un archivo original' : `${left.size} archivos originales`} de audio, video o PDF que todavía ${left.size === 1 ? 'tiene' : 'tienen'} los nombres.` : ''}`),
      })
    } catch (e) {
      setState({ kind: 'error', msg: tr(`Could not export: ${(e as Error).message}`, `No se pudo exportar: ${(e as Error).message}`) })
    }
  }

  // On the window: when the download starts, its button is disabled and the dialog loses the focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const on = rows.filter((r) => r.on).length
  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette pseudo" role="dialog" aria-label={tr('Pseudonymize', 'Seudonimizar')} onMouseDown={(e) => e.stopPropagation()}>
        <header className="pseudo-head">
          <ShieldCheck size={18} />
          <h2>{tr('Pseudonymize', 'Seudonimizar')}</h2>
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label={tr('Close', 'Cerrar')}>
            <X size={16} />
          </button>
        </header>
        <p className="muted small pseudo-intro">
          {tr('Replaces the names of people, schools or places with pseudonyms in the text of interviews and transcripts, in document and quote names, in comments and in memos. Quotes still mark the same thing. The suggested ones are capitalized words in the middle of a sentence: check them and select the ones that are names.', 'Reemplaza nombres de personas, colegios o lugares por seudónimos en el texto de las entrevistas y transcripciones, en los nombres de documentos y citas, en los comentarios y en los memos. Las citas siguen marcando lo mismo. Los propuestos son palabras con mayúscula en medio de una oración: revisa y marca los que son nombres.')}
        </p>
        <div className="pseudo-add">
          <input
            placeholder={tr('Add a missing name (e.g. “Los Aromos School”)', 'Agregar un nombre que falte (p. ej. «Escuela Los Aromos»)')}
            value={extra}
            onChange={(e) => setExtra(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && addExtra()}
          />
          <button className="ghost small" onClick={addExtra} disabled={!extra.trim()}>
            <Plus size={13} /> {tr('Add', 'Agregar')}
          </button>
        </div>
        <ul className="pseudo-list">
          {rows.map((r, i) => (
            <li key={`${r.term}-${i}`} className={r.on ? 'on' : ''}>
              <label>
                <input type="checkbox" checked={r.on} onChange={(e) => toggle(i, e.target.checked)} />
                <span className="pseudo-term">{r.term}</span>
                {r.seen !== undefined && <span className="muted small">{r.seen}×</span>}
              </label>
              <span className="muted small">→</span>
              <input className="pseudo-by" value={r.by} placeholder={tr('pseudonym', 'seudónimo')} aria-label={tr(`Pseudonym for ${r.term}`, `Seudónimo para ${r.term}`)} onChange={(e) => set(i, { by: e.target.value, on: true })} />
            </li>
          ))}
          {!rows.length && <li className="muted small">{tr('No likely names were found. Add the ones you want to replace.', 'No se encontraron nombres probables. Agrega los que quieras reemplazar.')}</li>}
        </ul>
        <footer className="pseudo-foot">
          <span className="small">
            {cmd ? (
              <>
                {tr(<><strong>{cmd.inTexts.toLocaleString(locale)}</strong> {cmd.inTexts === 1 ? 'occurrence' : 'occurrences'} in the text of{' '}
                {plural(cmd.sources, 'document')}
                {cmd.fields > 0 && `, and ${cmd.fields.toLocaleString(locale)} ${cmd.fields === 1 ? 'name, comment or memo' : 'names, comments or memos'}`}.</>, <><strong>{cmd.inTexts.toLocaleString(locale)}</strong> {cmd.inTexts === 1 ? 'aparición' : 'apariciones'} en el texto de{' '}
                {plural(cmd.sources, 'documento')}
                {cmd.fields > 0 && `, y ${cmd.fields.toLocaleString(locale)} ${cmd.fields === 1 ? 'nombre, comentario o memo' : 'nombres, comentarios o memos'}`}.</>)}
              </>
            ) : on ? (
              tr('Those names do not appear in the project.', 'Esos nombres no aparecen en el proyecto.')
            ) : (
              tr('Select at least one name.', 'Marca al menos un nombre.')
            )}
            {cmd && cmd.originals.length > 0 && (
              <span className="warn-text"> {tr('The original audio or PDF of', 'El audio o PDF original de')} {cmd.originals.length === 1 ? tr(`“${cmd.originals[0]}”`, `«${cmd.originals[0]}»`) : tr(`${cmd.originals.length} documents`, `${cmd.originals.length} documentos`)} {tr('still has the names.', 'sigue con los nombres.')}</span>
            )}
          </span>
          <div className="pseudo-actions">
            <button className="primary small" disabled={!cmd || state.kind === 'working'} onClick={() => void downloadCopy()}>
              {tr('Download pseudonymized copy', 'Descargar copia seudonimizada')}
            </button>
            <button
              className="ghost small"
              disabled={!cmd || state.kind === 'working'}
              title={tr(`Replaces the names in this project (undo with ${MOD}Z)`, `Reemplaza los nombres en este proyecto (se deshace con ${MOD}Z)`)}
              onClick={() => {
                if (!cmd) return
                run(cmd)
                onClose()
              }}
            >
              {tr('Apply to this project', 'Aplicar a este proyecto')}
            </button>
          </div>
          {state.kind !== 'idle' && <p className={`small ${state.kind === 'error' ? 'error-box' : state.kind === 'done' ? 'ok-box' : 'muted'}`}>{state.msg}</p>}
        </footer>
      </div>
    </div>
  )
}
