// “Bring in another coder's work”: read their .qdpx, show what will be added and, if confirmed, merge it in a
// single step (undone with ⌘Z). The logic is in store/merge.ts.

import { FileUp, UsersRound } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { ImportError, importRefiQda } from '../../qdpx/import.ts'
import { locale, tr } from '../../i18n.ts'
import type { Archive, Project } from '../../qdpx/model.ts'
import { mergeIsEmpty, planMerge, relinkFiles, type MergeSummary } from '../../store/merge.ts'
import type { Edit } from '../edit.tsx'
import { plural } from '../helpers.ts'
import { MOD } from '../keys.ts'

/** “1 codificación”, “3 codificaciones” (plural() only adds an s). */
const pl = (n: number, one: string, many: string) => `${n.toLocaleString(locale)} ${n === 1 ? one : many}`
const codings = (n: number) => pl(n, tr('coding', 'codificación'), tr('codings', 'codificaciones'))

type State =
  | { step: 'idle' }
  | { step: 'reading'; fileName: string }
  | { step: 'preview'; fileName: string; other: Project; archive: Archive }
  | { step: 'working' }
  | { step: 'done'; summary: MergeSummary }
  | { step: 'error'; message: string }

const anonymousOwn = (p: Project) => Object.values(p.codings).filter((c) => !c.createdBy && !p.selections[c.selectionId]?.createdBy).length

export function MergeCoder({
  p,
  edit,
  storeFile,
  onMerged,
  meName,
}: {
  p: Project
  edit: Edit
  /** name of whoever codes on this computer: by default, own work without an author goes under their name */
  meName?: string
  storeFile?: (name: string, bytes: Uint8Array) => Promise<string>
  /** after merging */
  onMerged?: () => void
}) {
  const [state, setState] = useState<State>({ step: 'idle' })
  const [otherName, setOtherName] = useState('')
  const [ownName, setOwnName] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const ownAnon = anonymousOwn(p)

  const plan = useMemo(
    () => (state.step === 'preview' ? planMerge(p, state.other, { otherName, ownName }, state.fileName) : undefined),
    [p, state, otherName, ownName],
  )

  const read = async (file: File) => {
    setState({ step: 'reading', fileName: file.name })
    try {
      const { project, archive } = await importRefiQda({ fileName: file.name, data: new Uint8Array(await file.arrayBuffer()) })
      if (project.report.kind === 'libro-de-codigos')
        return setState({ step: 'error', message: tr('That file is only a codebook (.qdc): it has no quotes or codings from anyone.', 'Ese archivo es solo un libro de códigos (.qdc): no trae citas ni codificaciones de nadie.') })
      setOtherName('')
      setOwnName(meName ?? '')
      setState({ step: 'preview', fileName: file.name, other: project, archive })
    } catch (e) {
      setState({ step: 'error', message: e instanceof ImportError ? e.message : tr(`The file could not be read: ${(e as Error).message}`, `No se pudo leer el archivo: ${(e as Error).message}`) })
    }
  }

  const confirm = async () => {
    if (state.step !== 'preview' || !plan) return
    const { archive } = state
    setState({ step: 'working' })
    try {
      // The PDFs, images, audio files and .docx of new documents are copied next to this project.
      const copied = new Map<string, string>()
      for (const f of plan.files) {
        if (!storeFile || !archive.has(f.zipEntry)) continue
        const name = `${f.sourceId}-${f.zipEntry.split('/').pop()}`
        copied.set(`${f.sourceId}:${f.field}`, await storeFile(name, await archive.read(f.zipEntry)))
      }
      edit.run(relinkFiles(plan.command, copied))
      setState({ step: 'done', summary: plan.summary })
      onMerged?.()
    } catch (e) {
      setState({ step: 'error', message: tr(`Could not bring it in: ${(e as Error).message}`, `No se pudo traer: ${(e as Error).message}`) })
    }
  }

  const s = plan?.summary
  const needsName = !!s && s.otrasSinAutor > 0 && !otherName.trim()

  return (
    <section className="card merge-card">
      <div className="card-head">
        <h2>
          <UsersRound size={16} /> {tr("Bring in another coder's work", 'Traer el trabajo de otro codificador')}
        </h2>
      </div>
      <p className="muted small">
        {tr(
          <>
            If someone else (your advisor, a second coder) coded the same interviews on their computer, ask them to export their project as .qdpx (from this app,
            ATLAS.ti or NVivo) and bring it in here. Their quotes and codings are added to yours under their name, without duplicating what is already here.
          </>,
          <>
            Si otra persona (tu director, un segundo codificador) codificó las mismas entrevistas en su computador, pídele que exporte su proyecto como .qdpx
            (desde esta aplicación, ATLAS.ti o NVivo) y tráelo aquí. Sus citas y codificaciones se suman a las tuyas con su nombre, sin duplicar lo que ya
            está.
          </>,
        )}
      </p>
      <input
        ref={input}
        type="file"
        accept=".qdpx,.qde,.xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void read(f)
        }}
      />
      {(state.step === 'idle' || state.step === 'done' || state.step === 'error') && (
        <div className="merge-actions">
          <button className="primary small" onClick={() => input.current?.click()}>
            <FileUp size={14} /> {tr('Choose their .qdpx file…', 'Elegir su archivo .qdpx…')}
          </button>
        </div>
      )}
      {state.step === 'reading' && <p className="muted small">{tr(<>Reading {state.fileName}…</>, <>Leyendo {state.fileName}…</>)}</p>}
      {state.step === 'working' && <p className="muted small">{tr('Bringing it in…', 'Trayendo…')}</p>}
      {state.step === 'error' && <p className="error-box small">{state.message}</p>}
      {state.step === 'done' && (
        <p className="ok-box small">
          {tr(
            <>
              Done: {codings(state.summary.codificaciones.nuevas)} added
              {state.summary.porCodificador.length > 0 && ` from ${state.summary.porCodificador.map((x) => x.name).join(', ')}`}. If something doesn't look right, undo it with
              {MOD}Z.
            </>,
            <>
              Listo: se agregaron {codings(state.summary.codificaciones.nuevas)}
              {state.summary.porCodificador.length > 0 && ` de ${state.summary.porCodificador.map((x) => x.name).join(', ')}`}. Si algo no calza, deshazlo con
              {MOD}Z.
            </>,
          )}
        </p>
      )}
      {state.step === 'preview' && s && (
        <div className="merge-preview">
          <p className="merge-file">
            <strong>{state.fileName}</strong> <span className="muted small">· {state.other.name}</span>
          </p>
          {mergeIsEmpty(s) ? (
            <p className="muted small">{tr('There is nothing new to bring in: everything in that file is already in this project.', 'No hay nada nuevo que traer: todo lo de ese archivo ya está en este proyecto.')}</p>
          ) : (
            <>
              {(s.otrasSinAutor > 0 || ownAnon > 0) && (
                <div className="merge-names">
                  {s.otrasSinAutor > 0 && (
                    <label>
                      <span>{tr(<>Who coded that file? ({codings(s.otrasSinAutor)} without a name)</>, <>¿Quién codificó ese archivo? ({codings(s.otrasSinAutor)} sin nombre)</>)}</span>
                      <input autoFocus value={otherName} placeholder={tr('Name, e.g. Advisor', 'Nombre, p. ej. Director')} onChange={(e) => setOtherName(e.target.value)} />
                    </label>
                  )}
                  {ownAnon > 0 && (
                    <label>
                      <span>{tr(<>Put your {codings(ownAnon)} without a name under (optional)</>, <>Tus {codings(ownAnon)} sin nombre quedan a nombre de (opcional)</>)}</span>
                      <input value={ownName} placeholder={tr('Your name, e.g. PhD student', 'Tu nombre, p. ej. Doctorando')} onChange={(e) => setOwnName(e.target.value)} />
                    </label>
                  )}
                </div>
              )}
              <table className="merge-summary">
                <tbody>
                  <tr>
                    <th>{tr('Documents', 'Documentos')}</th>
                    <td>
                      {s.documentos.porGuid + s.documentos.porTexto} {tr('already here', 'ya estaban')}
                      {s.documentos.porTexto > 0 && tr(` (${s.documentos.porTexto} recognized by their text)`, ` (${s.documentos.porTexto} reconocidos por su texto)`)}
                      {s.documentos.nuevos > 0 && <strong> · {pl(s.documentos.nuevos, tr('new document', 'documento nuevo'), tr('new documents', 'documentos nuevos'))}</strong>}
                    </td>
                  </tr>
                  <tr>
                    <th>{tr('Codes', 'Códigos')}</th>
                    <td>
                      {s.codigos.porGuid + s.codigos.porRuta} {tr('already here', 'ya estaban')}
                      {s.codigos.porRuta > 0 && tr(` (${s.codigos.porRuta} recognized by their name)`, ` (${s.codigos.porRuta} reconocidos por su nombre)`)}
                      {s.codigos.nuevos > 0 && <strong> · {pl(s.codigos.nuevos, tr('new code', 'código nuevo'), tr('new codes', 'códigos nuevos'))}</strong>}
                    </td>
                  </tr>
                  <tr>
                    <th>{tr('Quotes', 'Citas')}</th>
                    <td>
                      <strong>{pl(s.citas.nuevas, tr('new', 'nueva'), tr('new', 'nuevas'))}</strong>
                      {s.citas.yaEstaban > 0 && tr(` · ${s.citas.yaEstaban} already here`, ` · ${s.citas.yaEstaban} ya estaban`)}
                    </td>
                  </tr>
                  <tr>
                    <th>{tr('Codings', 'Codificaciones')}</th>
                    <td>
                      <strong>{pl(s.codificaciones.nuevas, tr('new', 'nueva'), tr('new', 'nuevas'))}</strong>
                      {s.porCodificador.length > 0 && ` (${s.porCodificador.map((x) => `${x.name || otherName || '…'}: ${x.n}`).join(', ')})`}
                      {s.codificaciones.yaEstaban > 0 && tr(` · ${s.codificaciones.yaEstaban} already here`, ` · ${s.codificaciones.yaEstaban} ya estaban`)}
                    </td>
                  </tr>
                  {(s.memos.nuevos > 0 || s.otros.variables + s.otros.vinculos + s.otros.grupos > 0) && (
                    <tr>
                      <th>{tr('Also', 'Además')}</th>
                      <td>
                        {[
                          s.memos.nuevos && plural(s.memos.nuevos, 'memo'),
                          s.otros.grupos && plural(s.otros.grupos, tr('group', 'grupo')),
                          s.otros.variables && plural(s.otros.variables, 'variable'),
                          s.otros.vinculos && pl(s.otros.vinculos, tr('relation between codes', 'relación entre códigos'), tr('relations between codes', 'relaciones entre códigos')),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                    </tr>
                  )}
                  {s.propiasSinAutor > 0 && (
                    <tr>
                      <th>{tr('Your codings', 'Tus codificaciones')}</th>
                      <td>
                        {tr(
                          <>
                            {codings(s.propiasSinAutor)} will be under the name {ownName.trim()}
                          </>,
                          <>
                            {codings(s.propiasSinAutor)} {s.propiasSinAutor === 1 ? 'queda' : 'quedan'} a nombre de {ownName.trim()}
                          </>,
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {s.conflictos.length > 0 && (
                <details className="merge-conflicts">
                  <summary>
                    {tr(
                      <>
                        {plural(s.conflictos.length, 'difference')} with this project: what this project has is kept
                      </>,
                      <>
                        {plural(s.conflictos.length, 'diferencia')} con este proyecto: se mantiene lo de este proyecto
                      </>,
                    )}
                  </summary>
                  <ul>
                    {s.conflictos.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                </details>
              )}
              {s.noSeTraen.length > 0 && <p className="muted small">{tr('Not brought in:', 'No se traen:')} {s.noSeTraen.join(', ')}.</p>}
            </>
          )}
          <div className="merge-actions">
            {!mergeIsEmpty(s) && (
              <button className="primary small" disabled={needsName} onClick={() => void confirm()} title={needsName ? tr('Write who coded that file', 'Escribe quién codificó ese archivo') : undefined}>
                {tr('Bring in', 'Traer')} {codings(s.codificaciones.nuevas)}
              </button>
            )}
            <button className="ghost small" onClick={() => setState({ step: 'idle' })}>
              {mergeIsEmpty(s) ? tr('Close', 'Cerrar') : tr('Cancel', 'Cancelar')}
            </button>
            {!mergeIsEmpty(s) && <span className="muted small">{tr(`It is a single step: undo it with ${MOD}Z.`, `Es un solo paso: se deshace con ${MOD}Z.`)}</span>}
          </div>
        </div>
      )}
    </section>
  )
}
