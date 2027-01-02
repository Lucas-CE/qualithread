import { useCallback, useEffect, useRef, useState } from 'react'
import { isDemoName } from './demo/demoName.ts'
import { ImportError, importRefiQda } from './qdpx/import.ts'
import { backupProject, createProject, listBackups, openProject, restoreBackup, storeImported, type OpenProject } from './store/browser.ts'
import { useSession } from './store/session.ts'
import { readHistory } from './store/history.ts'
import { cmdStartStudy } from './store/study.ts'
import { Explorer } from './ui/Explorer.tsx'
import type { BackupsApi } from './ui/Backups.tsx'
import { Home } from './ui/Home.tsx'
import { visited } from './ui/nav.ts'
import { ArchiveContext } from './ui/projectMedia.ts'
import { tr } from './i18n.ts'

/** How often an automatic backup is saved while there are changes. */
const BACKUP_EVERY_MS = 10 * 60 * 1000
/** On opening, a backup is saved if the last one is older than this. */
const BACKUP_ON_OPEN_IF_OLDER_MS = 30 * 60 * 1000

/** Coded quotes from which the AI is worth getting ready (suggestions start at 8). */
const PRELOAD_AI_FROM = 5

type State =
  | { status: 'home' }
  | { status: 'busy'; message: string }
  /** version: changes when a backup is restored, to mount the project again from scratch */
  | { status: 'open'; open: OpenProject; fresh: boolean; version?: number; files?: File[] }

export default function App() {
  // After reloading the page (or changing the language) the project that was open is opened again.
  const [state, setState] = useState<State>(() => (visited() ? { status: 'busy', message: tr('Opening your project…', 'Abriendo tu proyecto…') } : { status: 'home' }))
  const [error, setError] = useState<string>()

  const openById = useCallback(async (id: string, name?: string) => {
    setError(undefined)
    setState({ status: 'busy', message: name ? tr(`Opening ${name}…`, `Abriendo ${name}…`) : tr('Opening your project…', 'Abriendo tu proyecto…') })
    try {
      setState({ status: 'open', open: await openProject(id), fresh: false })
    } catch (e) {
      console.error(e)
      window.history.replaceState(null, '')
      setError((e as Error).message)
      setState({ status: 'home' })
    }
  }, [])

  const reopened = useRef(false)
  useEffect(() => {
    const v = visited()
    if (v && !reopened.current) void openById(v.projectId)
    reopened.current = true
  }, [openById])

  // On the home screen, the browser's Forward (or Back) button can lead to a project.
  useEffect(() => {
    if (state.status !== 'home') return
    const onPop = () => {
      const v = visited()
      if (v) void openById(v.projectId)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [state.status, openById])

  if (state.status === 'open') {
    return (
      <Workspace
        key={`${state.open.id}-${state.version ?? 0}`}
        open={state.open}
        fresh={state.fresh}
        files={state.files}
        onClose={async (flush) => {
          await flush()
          await state.open.db.close()
          setState({ status: 'home' })
        }}
        onRestore={async (flush, name) => {
          await flush()
          const open = await restoreBackup(state.open.id, name)
          setState({ status: 'open', open, fresh: false, version: (state.version ?? 0) + 1 })
        }}
      />
    )
  }

  return (
    <Home
      busy={state.status === 'busy' ? state.message : undefined}
      error={error}
      onImport={async (fileName, data) => {
        setError(undefined)
        setState({ status: 'busy', message: tr(`Importing ${fileName}…`, `Importando ${fileName}…`) })
        try {
          const { project, archive } = await importRefiQda({ fileName, data })
          setState({ status: 'busy', message: tr('Saving the project on this computer…', 'Guardando el proyecto en este computador…') })
          const open = await storeImported(project, archive, new Uint8Array(data))
          setState({ status: 'open', open, fresh: !isDemoName(project.name) })
        } catch (e) {
          console.error(e)
          setError(e instanceof ImportError ? e.message : tr(`The file could not be imported: ${(e as Error).message}`, `No se pudo importar el archivo: ${(e as Error).message}`))
          setState({ status: 'home' })
        }
      }}
      onCreate={async (name, files, start) => {
        setError(undefined)
        setState({ status: 'busy', message: tr('Creating the project…', 'Creando el proyecto…') })
        try {
          setState({ status: 'open', open: await createProject(name, start && cmdStartStudy({}, start.question, start.belief)), fresh: true, files })
        } catch (e) {
          console.error(e)
          setError(tr(`The project could not be created: ${(e as Error).message}`, `No se pudo crear el proyecto: ${(e as Error).message}`))
          setState({ status: 'home' })
        }
      }}
      onOpen={(info) => void openById(info.id, info.name)}
    />
  )
}

function Workspace({
  open,
  fresh,
  files,
  onClose,
  onRestore,
}: {
  open: OpenProject
  fresh: boolean
  /** interviews dropped on the home screen: they are added as soon as the new project opens */
  files?: File[]
  onClose: (flush: () => Promise<void>) => void
  onRestore: (flush: () => Promise<void>, name: string) => Promise<void>
}) {
  const session = useSession(open.db, open.project)
  const backedUp = useRef(open.project)
  const project = useRef(session.project)
  const flush = useRef(session.flush)
  useEffect(() => {
    project.current = session.project
    flush.current = session.flush
  })

  // This computer's AI (code suggestions, search by meaning) gets ready on its own in the background, but only once
  // there are coded quotes to work with: someone just looking around does not download it (over 100 MB).
  const worthPreloading = Object.values(session.project.selections).filter((q) => q.codingIds.length > 0).length >= PRELOAD_AI_FROM
  useEffect(() => {
    if (!worthPreloading || isDemoName(project.current.name)) return
    const t = window.setTimeout(async () => {
      const [{ preloadEmbedModel }, { examples }] = await Promise.all([import('./ai/embed.ts'), import('./analysis/suggest.ts')])
      void preloadEmbedModel(() => examples(project.current).map((e) => e.text))
    }, 8000)
    return () => window.clearTimeout(t)
  }, [worthPreloading])

  // Automatic backups: on opening (if the last one is old) and every 10 minutes if there were changes.
  useEffect(() => {
    let stop = false
    void listBackups(open.id).then((list) => {
      if (!stop && (!list[0] || Date.now() - list[0].at.getTime() > BACKUP_ON_OPEN_IF_OLDER_MS)) void backupProject(open.id).catch(console.error)
    })
    const timer = window.setInterval(async () => {
      if (project.current === backedUp.current) return
      backedUp.current = project.current
      await flush.current()
      await backupProject(open.id).catch(console.error)
    }, BACKUP_EVERY_MS)
    return () => {
      stop = true
      window.clearInterval(timer)
    }
  }, [open.id])

  // The log is read from the database, after pending changes are saved.
  const loadHistory = useCallback(async () => {
    await flush.current()
    return readHistory(open.db)
  }, [open.db])
  const backups: BackupsApi = {
    list: () => listBackups(open.id),
    now: async () => {
      await session.flush()
      backedUp.current = project.current
      await backupProject(open.id)
    },
    restore: (name) => onRestore(session.flush, name),
  }
  // Just imported or created: the project overview. Otherwise, straight to the documents.
  return (
    <ArchiveContext value={open.archive}>
      <Explorer
        projectId={open.id}
        session={session}
        archive={open.archive}
        storeFile={open.storeFile}
        fresh={fresh}
        files={files}
        backups={backups}
        history={loadHistory}
        onClose={async () => {
          // On leaving, one last backup if something was not backed up.
          if (project.current !== backedUp.current) await backups.now().catch(console.error)
          onClose(session.flush)
        }}
      />
    </ArchiveContext>
  )
}
