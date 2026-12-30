import { useCallback, useEffect, useRef, useState } from 'react'
import { ImportError, importRefiQda } from './qdpx/import.ts'
import { backupProject, createProject, listBackups, openProject, restoreBackup, storeImported, type OpenProject } from './store/browser.ts'
import { useSession } from './store/session.ts'
import { readHistory } from './store/history.ts'
import { Explorer } from './ui/Explorer.tsx'
import type { BackupsApi } from './ui/Backups.tsx'
import { Home } from './ui/Home.tsx'
import { ArchiveContext } from './ui/projectMedia.ts'
import { tr } from './i18n.ts'

/** How often an automatic backup is saved while there are changes. */
const BACKUP_EVERY_MS = 10 * 60 * 1000
/** On opening, a backup is saved if the last one is older than this. */
const BACKUP_ON_OPEN_IF_OLDER_MS = 30 * 60 * 1000

type State =
  | { status: 'home' }
  | { status: 'busy'; message: string }
  /** version: changes when a backup is restored, to mount the project again from scratch */
  | { status: 'open'; open: OpenProject; fresh: boolean; version?: number }

export default function App() {
  const [state, setState] = useState<State>({ status: 'home' })
  const [error, setError] = useState<string>()

  if (state.status === 'open') {
    return (
      <Workspace
        key={`${state.open.id}-${state.version ?? 0}`}
        open={state.open}
        fresh={state.fresh}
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
          setState({ status: 'open', open, fresh: true })
        } catch (e) {
          console.error(e)
          setError(e instanceof ImportError ? e.message : tr(`The file could not be imported: ${(e as Error).message}`, `No se pudo importar el archivo: ${(e as Error).message}`))
          setState({ status: 'home' })
        }
      }}
      onCreate={async (name) => {
        setError(undefined)
        setState({ status: 'busy', message: tr('Creating the project…', 'Creando el proyecto…') })
        try {
          setState({ status: 'open', open: await createProject(name), fresh: true })
        } catch (e) {
          console.error(e)
          setError(tr(`The project could not be created: ${(e as Error).message}`, `No se pudo crear el proyecto: ${(e as Error).message}`))
          setState({ status: 'home' })
        }
      }}
      onOpen={async (info) => {
        setError(undefined)
        setState({ status: 'busy', message: tr(`Opening ${info.name}…`, `Abriendo ${info.name}…`) })
        try {
          setState({ status: 'open', open: await openProject(info.id), fresh: false })
        } catch (e) {
          console.error(e)
          setError((e as Error).message)
          setState({ status: 'home' })
        }
      }}
    />
  )
}

function Workspace({
  open,
  fresh,
  onClose,
  onRestore,
}: {
  open: OpenProject
  fresh: boolean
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

  // This computer's AI (code suggestions, search by meaning) gets ready on its own in the background,
  // a few seconds after the project opens, so it does not compete with the opening.
  useEffect(() => {
    const t = window.setTimeout(async () => {
      const [{ preloadEmbedModel }, { examples }] = await Promise.all([import('./ai/embed.ts'), import('./analysis/suggest.ts')])
      void preloadEmbedModel(() => examples(project.current).map((e) => e.text))
    }, 8000)
    return () => window.clearTimeout(t)
  }, [])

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
