// Home screen: projects saved in this browser, create a new one or import a .qdpx.

import { BookOpen, ChevronRight, LoaderCircle, Plus, Upload } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { isDemoName } from '../demo/demoName.ts'
import { shortOrigin } from '../qdpx/origin.ts'
import { deleteProject, listProjects } from '../store/browser.ts'
import type { StoredProjectInfo } from '../store/persist.ts'
import { LangToggle, Logo, ThemeToggle } from './chrome.tsx'
import { ConfirmDelete } from './edit.tsx'
import { AtlasExportSteps, FirstSteps, InstallHint } from './FirstSteps.tsx'
import { initials } from './helpers.ts'
import { ReportLink } from './ReportProblem.tsx'
import { setReportContext } from '../diagnostics/capture.ts'
import { lang, locale, tr } from '../i18n.ts'
import { NAME } from '../brand.ts'

export function Home({
  busy,
  error,
  onImport,
  onOpen,
  onCreate,
}: {
  busy?: string
  error?: string
  onImport: (fileName: string, data: ArrayBuffer) => void
  onOpen: (info: StoredProjectInfo) => void
  onCreate: (name: string) => void
}) {
  const [dragging, setDragging] = useState(false)
  const [examples, setExamples] = useState<string[]>([])
  const [projects, setProjects] = useState<StoredProjectInfo[]>()
  const [storageError, setStorageError] = useState<string>()
  const [newName, setNewName] = useState<string | null>(null)
  const blocked = !!busy || !!storageError

  const refresh = useCallback(() => {
    listProjects()
      .then(setProjects)
      .catch((e: Error) => {
        setStorageError(e.message)
        setProjects([])
      })
  }, [])

  useEffect(() => setReportContext({ screen: tr('Home', 'Inicio') }), [])

  useEffect(() => {
    refresh()
    if (!import.meta.env.DEV) return
    fetch('/__fixtures/list.json')
      .then((r) => (r.ok ? r.json() : []))
      .then(setExamples)
      .catch(() => setExamples([]))
  }, [refresh])

  const loadFile = async (file: File) => onImport(file.name, await file.arrayBuffer())
  const loadExample = async (name: string) => {
    const res = await fetch(`/__fixtures/${encodeURIComponent(name)}`)
    onImport(name, await res.arrayBuffer())
  }

  // The example is built in the browser (fictional interviews, plus the PDF and the image in public/demo/) and comes in
  // the same way as a .qdpx.
  const loadDemo = async () => {
    const { demoQdpx } = await import('../demo/demoProject.ts')
    const bytes = await demoQdpx(async (file) => {
      const res = await fetch(`${import.meta.env.BASE_URL}demo/${file}`)
      if (!res.ok) throw new Error(tr(`Could not fetch ${file} from the example (${res.status}).`, `No se pudo traer ${file} del ejemplo (${res.status}).`))
      return new Uint8Array(await res.arrayBuffer())
    })
    onImport(tr('example-project.qdpx', 'proyecto-de-ejemplo.qdpx'), bytes.slice().buffer)
  }
  const demoButton = (className: string, label = tr('Try it with an example project', 'Probar con un proyecto de ejemplo')) => (
    <button type="button" className={className} disabled={blocked} onClick={() => void loadDemo()} title={tr('Fictional interviews with teachers, a PDF report and an image, already coded: to look around the app without bringing in your data', 'Entrevistas ficticias a profesores, un informe en PDF y una imagen, ya codificados: para mirar la app sin traer tus datos')}>
      <BookOpen size={15} /> {label}
    </button>
  )

  const hasProjects = !!projects && projects.length > 0
  const importButton = (kind: 'ghost' | 'primary') => (
    <label className={`${kind} file${blocked ? ' disabled' : ''}`}>
      <Upload size={15} /> {tr('Import .qdpx', 'Importar .qdpx')}
      <input
        type="file"
        accept=".qdpx,.qde,.qdc,.xml"
        disabled={blocked}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void loadFile(file)
          e.target.value = ''
        }}
      />
    </label>
  )
  const importLabel = importButton('ghost')
  const createForm =
    newName === null ? null : (
      <form
        className="new-project"
        onSubmit={(e) => {
          e.preventDefault()
          if (newName.trim()) onCreate(newName.trim())
        }}
      >
        <input autoFocus placeholder={tr('Project name (e.g. Rural teachers thesis)', 'Nombre del proyecto (p. ej. Tesis docentes rurales)')} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNewName(null)} />
        <button className="primary" type="submit" disabled={blocked || !newName.trim()}>
          {tr('Create project', 'Crear proyecto')}
        </button>
        <button className="ghost" type="button" onClick={() => setNewName(null)}>
          {tr('Cancel', 'Cancelar')}
        </button>
      </form>
    )

  return (
    <div
      className="landing"
      onDragOver={(e) => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget || !(e.currentTarget as Node).contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const file = e.dataTransfer.files[0]
        if (file && !blocked) void loadFile(file)
      }}
    >
      <header className="landing-top">
        <Logo size={26} />
        <span className="wordmark">{NAME}</span>
        <span className="spacer" />
        <LangToggle disabled={!!busy} />
        <ThemeToggle />
      </header>

      <div className="landing-box">
        {hasProjects ? (
          <header className="page-head">
            <div className="titles">
              <p className="label-mono">{tr('On this computer', 'En este computador')}</p>
              <h1>{tr('Projects', 'Proyectos')}</h1>
            </div>
            <div className="actions">
              {importLabel}
              <button className="primary" disabled={blocked} onClick={() => setNewName('')}>
                <Plus size={15} /> {tr('New project', 'Nuevo proyecto')}
              </button>
            </div>
          </header>
        ) : (
          projects && (
            <header className="hero">
              <span className="pill">
                <span className="dot" /> {tr('Private · everything stays on your computer', 'Privado · todo queda en tu computador')}
              </span>
              <h1>{tr('Qualitative analysis, without the friction.', 'Análisis cualitativo, sin fricción.')}</h1>
              <p>{tr('Code interviews, PDFs and images, write memos and compare codes across documents. Nothing is uploaded to any server.', 'Codifica entrevistas, PDF e imágenes, escribe memos y compara códigos entre documentos. Nada se sube a ningún servidor.')}</p>
              <div className="hero-actions">{demoButton('ghost')}</div>
            </header>
          )
        )}

        {createForm && <section className="card">{createForm}</section>}

        {hasProjects && (
          <section className="projects">
            <ul>
              {projects.map((pr) => (
                <li key={pr.id} className="project-card">
                  <button className="project-open" onClick={() => onOpen(pr)} disabled={!!busy}>
                    <span className="project-avatar">{initials(pr.name)}</span>
                    <span className="project-info">
                      <strong>{pr.name}</strong>
                      <span className="project-stats">
                        <span>
                          <b>{pr.documents.toLocaleString(locale)}</b>
                          {pr.documents === 1 ? tr('document', 'documento') : tr('documents', 'documentos')}
                        </span>
                        <span>
                          <b>{pr.quotations.toLocaleString(locale)}</b>
                          {pr.quotations === 1 ? tr('quote', 'cita') : tr('quotes', 'citas')}
                        </span>
                        <span>
                          <b>{pr.codes.toLocaleString(locale)}</b>
                          {pr.codes === 1 ? tr('code', 'código') : tr('codes', 'códigos')}
                        </span>
                        <span>
                          <b>{pr.memos.toLocaleString(locale)}</b>
                          {pr.memos === 1 ? 'memo' : 'memos'}
                        </span>
                      </span>
                    </span>
                    <span className="project-when" title={pr.origin ? tr(`Imported from ${pr.origin}`, `Importado desde ${pr.origin}`) : undefined}>
                      {pr.lastChange ? tr(`Edited ${fmtDate(pr.lastChange)}`, `Editado ${fmtDate(pr.lastChange)}`) : `${pr.origin ? tr('Imported', 'Importado') : tr('Created', 'Creado')} ${fmtDate(pr.importedAt)}`}
                      <br />
                      <span className="muted">{isDemoName(pr.name) ? tr('example project', 'proyecto de ejemplo') : pr.origin ? tr(`from ${shortOrigin(pr.origin)}`, `desde ${shortOrigin(pr.origin)}`) : tr('new project', 'proyecto nuevo')}</span>
                    </span>
                    <ChevronRight size={16} className="chev" />
                  </button>
                  <ConfirmDelete
                    question={tr('It will be deleted from this computer, with everything you coded here. Delete?', 'Se borrará de este computador, con todo lo que codificaste aquí. ¿Eliminar?')}
                    onConfirm={async () => {
                      await deleteProject(pr.id)
                      refresh()
                    }}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        {projects && !hasProjects && newName === null && <FirstSteps importButton={importButton('primary')} onCreate={blocked ? undefined : () => setNewName('')} />}

        {busy && (
          <p className="muted busy-line">
            <LoaderCircle size={15} className="spin" /> {busy}
          </p>
        )}
        {error && <p className="error-box">{error}</p>}
        {storageError && <p className="error-box">{storageError}</p>}

        {hasProjects && (
          <>
            <InstallHint />
            <details className="howto">
              <summary>{tr('How do I bring another project from ATLAS.ti?', '¿Cómo traigo otro proyecto desde ATLAS.ti?')}</summary>
              <AtlasExportSteps />
              <p className="muted small">{tr('Then use “Import .qdpx” or drag the file onto this window.', 'Después usa «Importar .qdpx» o arrastra el archivo a esta ventana.')}</p>
            </details>
          </>
        )}

        {examples.length > 0 && (
          <div className="examples">
            <p className="label-mono">{tr('Test files · development only', 'Archivos de prueba · solo en desarrollo')}</p>
            {examples.map((name) => (
              <button key={name} className="ghost small" disabled={blocked} onClick={() => void loadExample(name)}>
                {name}
              </button>
            ))}
          </div>
        )}

        <footer className="landing-foot">
          {hasProjects && !projects.some((pr) => isDemoName(pr.name)) && demoButton('linkish small', tr('Open the example project', 'Abrir el proyecto de ejemplo'))}
          <ReportLink />
        </footer>
      </div>

      {dragging && <div className="landing-drop">{tr('Drop the .qdpx file to import it', 'Suelta el archivo .qdpx para importarlo')}</div>}
    </div>
  )
}

function fmtDate(iso?: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((day(new Date()) - day(d)) / 86_400_000)
  const time = d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: lang === 'en' })
  if (days === 0) return tr(`today, ${time}`, `hoy, ${time}`)
  if (days === 1) return tr(`yesterday, ${time}`, `ayer, ${time}`)
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}
