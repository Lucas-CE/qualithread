// Open project: top bar, tabs, side list and the chosen view.

import { ChartColumn, Check, ChevronRight, CircleAlert, FileText, Image, LayoutDashboard, LoaderCircle, Music, NotebookPen, Plus, Redo2, Search, Tags, Undo2, Video, Waypoints, Layers, FileType2, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { onePerPassage } from '../analysis/passages.ts'
import type { Archive } from '../qdpx/model.ts'
import { cmdCreateCode, cmdCreateMemo, cmdCreateSet, makeCode, makeSet } from '../store/commands.ts'
import { cmdCreateGraph } from '../store/network.ts'
import type { SaveStatus, Session } from '../store/session.ts'
import { LangToggle, Logo, ThemeToggle, TopMore } from './chrome.tsx'
import { Analysis } from './analysis/Analysis.tsx'
import type { HistoryLoader } from './analysis/HistoryView.tsx'
import type { BackupsApi } from './Backups.tsx'
import { CodeTree } from './codes/CodeTree.tsx'
import { useCurrentCoder } from './coder.ts'
import { CoderMenu } from './CoderMenu.tsx'
import { CodeView } from './codes/CodeView.tsx'
import { CommandPalette } from './CommandPalette.tsx'
import { AddDocuments } from './document/AddDocuments.tsx'
import { DocumentView } from './document/DocumentView.tsx'
import type { Edit } from './edit.tsx'
import { DiskCopyReminder } from './DiskCopyReminder.tsx'
import { Equivalences } from './Equivalences.tsx'
import type { Equivalence } from './equivalences.ts'
import { useDiskCopy } from './useDiskCopy.ts'
import { ExportMenu } from './ExportMenu.tsx'
import { SetView } from './groups/SetView.tsx'
import { nextColor, selectionsByCode } from './helpers.ts'
import { MemoView } from './memos/MemoView.tsx'
import { NetworkView } from './networks/NetworkView.tsx'
import { MOD, SHIFT_MOD } from './keys.ts'
import { ANALYSIS_VIEWS, remember, TAB_LABEL, visited, type Go, type Nav } from './nav.ts'
import { Overview } from './Overview.tsx'
import { ReportButton } from './ReportProblem.tsx'
import { setReportContext } from '../diagnostics/capture.ts'
import { locale, tr } from '../i18n.ts'
import { NAME } from '../brand.ts'

export type { Go, Nav } from './nav.ts'

const ICON: Record<string, LucideIcon> = { text: FileText, pdf: FileType2, picture: Image, audio: Music, video: Video }

export function Explorer({
  projectId,
  session,
  archive,
  fresh,
  files,
  onClose,
  storeFile,
  backups,
  history,
}: {
  /** id of the project in this browser (to remember who is coding) */
  projectId: string
  session: Session
  backups: BackupsApi
  /** reads the change log (after saving what is pending) */
  history: HistoryLoader
  archive: Archive
  /** just imported or created: the overview opens */
  fresh: boolean
  /** files to add as soon as it opens (dropped on the home screen) */
  files?: File[]
  onClose: () => void
  storeFile: (name: string, bytes: Uint8Array) => Promise<string>
}) {
  const p = session.project
  const [nav, showNav] = useState<Nav>(() => {
    const v = visited()
    if (v?.projectId === projectId) return v.nav
    if (files?.length) return { tab: 'documentos', add: true }
    return !fresh && p.sourceOrder[0] ? { tab: 'documentos', sourceId: p.sourceOrder[0] } : { tab: 'resumen' }
  })
  const setNav = useCallback(
    (n: Nav) => {
      remember({ projectId, nav: n })
      showNav(n)
    },
    [projectId],
  )
  const waiting = useRef(files)
  const takeFiles = useCallback(() => {
    const f = waiting.current ?? []
    waiting.current = undefined
    return f
  }, [])

  // The browser's Back and Forward: another screen of this project, or out to the home screen.
  const firstNav = useRef(nav)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    remember({ projectId, nav: firstNav.current })
    const onPop = () => {
      // A field being written saves when it loses focus.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
      const v = visited()
      if (v?.projectId === projectId) showNav(v.nav)
      else close.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [projectId])
  const [filter, setFilter] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const [naming, setNaming] = useState<'codigo' | 'grupo' | 'red' | null>(null)
  const [draftName, setDraftName] = useState('')
  const [palette, setPalette] = useState(false)
  /** how many times the Export / "Who is coding?" menu was asked to open from ⌘K (each change opens it) */
  const [openExport, setOpenExport] = useState(0)
  const [openCoder, setOpenCoder] = useState(0)
  const byCode = useMemo(() => selectionsByCode(onePerPassage(p)), [p])
  /** The 5 codes with the most quotes, to start a network without having to look for them. */
  const topCodes = useMemo(
    () =>
      Object.keys(p.codes)
        .filter((id) => (byCode.get(id)?.length ?? 0) > 0)
        .sort((a, b) => (byCode.get(b)?.length ?? 0) - (byCode.get(a)?.length ?? 0))
        .slice(0, 5),
    [p, byCode],
  )
  const [coder, setCoder] = useCurrentCoder(projectId, p)
  const diskCopy = useDiskCopy(projectId, p)
  const edit: Edit = {
    run: session.run,
    userId: coder,
    recentCodeIds: recent,
    touchCode: (id) => setRecent((r) => [id, ...r.filter((x) => x !== id)].slice(0, 8)),
  }

  useEffect(() => {
    document.title = `${p.name} · ${NAME}`
    return () => {
      document.title = NAME
    }
  }, [p.name])

  // For "Report a problem": which tab it is on (only its name and the document type) and the project, from which the
  // report takes figures and the list of what must not appear. It is not cleared on unmount: if the screen fails,
  // the report still says where it was (the home screen changes it when shown).
  const kind = nav.tab === 'documentos' && nav.sourceId ? p.sources[nav.sourceId]?.kind : undefined
  const view = nav.tab === 'analisis' ? nav.view : undefined
  useEffect(() => {
    const label = TAB_LABEL[nav.tab]
    const detail = kind ? ` (${{ text: tr('text', 'texto'), pdf: 'PDF', picture: tr('image', 'imagen'), audio: 'audio', video: 'video' }[kind]})` : view ? ` › ${tr(ANALYSIS_VIEWS.find((v) => v.id === view)?.label ?? view, view)}` : ''
    setReportContext({ screen: label + detail, project: p })
  }, [nav.tab, kind, view, p])

  const go: Go = useCallback(
    (n) => {
      // When opening a tab without choosing anything, show the first one.
      if (n.tab === 'documentos' && !n.sourceId && !n.add) n = p.sourceOrder.length ? { ...n, sourceId: p.sourceOrder[0] } : { ...n, add: true }
      if (n.tab === 'codigos' && !n.codeId) n = { ...n, codeId: p.rootCodeIds[0] }
      if (n.tab === 'memos' && !n.noteId) n = { ...n, noteId: Object.keys(p.notes)[0] }
      if (n.tab === 'grupos' && !n.setId) n = { ...n, setId: Object.keys(p.sets)[0] }
      if (n.tab === 'redes' && !n.graphId) n = { ...n, graphId: Object.keys(p.graphs)[0] }
      setNav(n)
      setFilter('')
    },
    [p, setNav],
  )

  // Leads to the equivalent of something from ATLAS.ti; if it does not exist, to its row in the table of equivalents.
  const openEquivalence = useCallback(
    (e: Equivalence) => {
      const s = e.spot
      if ('nav' in s) go(s.nav)
      else if ('ui' in s) (s.ui === 'exportar' ? setOpenExport : setOpenCoder)((n) => n + 1)
      else go({ tab: 'equivalencias', focus: e.id })
    },
    [go],
  )

  const createCode = (name: string, parentId?: string) => {
    if (!name.trim()) return
    const code = makeCode(name, parentId, nextColor(p))
    session.run(cmdCreateCode(code))
    setNav({ tab: 'codigos', codeId: code.id })
  }
  const createMemo = (linkTo?: string) => {
    const cmd = cmdCreateMemo({ userId: coder }, tr('New memo', 'Memo nuevo'), linkTo)
    session.run(cmd)
    setNav({ tab: 'memos', noteId: cmd.noteId })
  }
  const createGraph = (name: string, ids: string[] = []) => {
    if (!name.trim()) return
    const cmd = cmdCreateGraph(p, name, ids)
    session.run(cmd)
    setNav({ tab: 'redes', graphId: cmd.graphId })
  }
  const createSet = (name: string) => {
    if (!name.trim()) return
    const g = makeSet(name)
    session.run(cmdCreateSet(g))
    setNav({ tab: 'grupos', setId: g.id })
  }

  // ⌘K / Ctrl+K opens the palette; also "/" outside a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setPalette((x) => !x)
      } else if (e.key === '/' && !typing) {
        e.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tabs: { id: Nav['tab']; label: string; icon: LucideIcon; n?: number }[] = [
    { id: 'resumen', label: TAB_LABEL.resumen, icon: LayoutDashboard },
    { id: 'documentos', label: TAB_LABEL.documentos, icon: FileText, n: p.sourceOrder.length },
    { id: 'codigos', label: TAB_LABEL.codigos, icon: Tags, n: Object.keys(p.codes).length },
    { id: 'memos', label: TAB_LABEL.memos, icon: NotebookPen, n: Object.keys(p.notes).length },
    { id: 'grupos', label: TAB_LABEL.grupos, icon: Layers, n: Object.keys(p.sets).length },
    { id: 'redes', label: TAB_LABEL.redes, icon: Waypoints, n: Object.keys(p.graphs).length },
    { id: 'analisis', label: TAB_LABEL.analisis, icon: ChartColumn },
  ]

  const f = filter.trim().toLowerCase()
  const nameInput = (kind: 'codigo' | 'grupo' | 'red', placeholder: string, onDone: (name: string) => void) =>
    naming === kind ? (
      <input
        className="filter"
        autoFocus
        placeholder={placeholder}
        value={draftName}
        onChange={(e) => setDraftName(e.target.value)}
        onBlur={() => setNaming(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onDone(draftName)
            setNaming(null)
          } else if (e.key === 'Escape') setNaming(null)
        }}
      />
    ) : null
  const startNaming = (kind: 'codigo' | 'grupo' | 'red') => {
    setDraftName('')
    setNaming(kind)
  }

  const sidebar = (
    <aside className="sidebar">
      <div className="filter-wrap">
        <Search size={14} />
        <input className="filter" placeholder={tr('Filter…', 'Filtrar…')} value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      {nav.tab === 'documentos' && (
        <>
          <button className={`ghost add${nav.add ? ' on' : ''}`} onClick={() => go({ tab: 'documentos', add: true })}>
            <Plus size={15} /> {tr('Document', 'Documento')}
          </button>
          <ul className="list">
            {p.sourceOrder
              .map((id) => p.sources[id])
              .filter((s) => !f || s.name.toLowerCase().includes(f))
              .map((s) => {
                // Distinct passages (NVivo exports one quote per code with the same range).
                const Icon = ICON[s.kind] ?? FileText
                const n = new Set(
                  s.selectionIds.map((id) => p.selections[id]).filter((x) => x && x.anchor.kind !== 'whole').map((x) => JSON.stringify(x.anchor)),
                ).size
                return (
                  <li key={s.id}>
                    <button className={nav.sourceId === s.id ? 'on' : ''} onClick={() => go({ tab: 'documentos', sourceId: s.id })}>
                      <Icon className="ico" size={15} />
                      <span className="label">{s.name}</span>
                      <span className="n">{n}</span>
                    </button>
                  </li>
                )
              })}
          </ul>
        </>
      )}
      {nav.tab === 'codigos' && (
        <>
          {nameInput('codigo', tr('Code name, then Enter', 'Nombre del código y Enter'), (name) => createCode(name)) ?? (
            <button className="ghost add" onClick={() => startNaming('codigo')}>
              <Plus size={15} /> {tr('Code', 'Código')}
            </button>
          )}
          <CodeTree p={p} byCode={byCode} activeId={nav.codeId} filter={f} go={go} />
        </>
      )}
      {nav.tab === 'memos' && (
        <>
          <button className="ghost add" onClick={() => createMemo()}>
            <Plus size={15} /> Memo
          </button>
          <ul className="list">
            {Object.values(p.notes)
              .filter((n) => !f || n.name.toLowerCase().includes(f) || n.text.toLowerCase().includes(f))
              .map((n) => (
                <li key={n.id}>
                  <button className={nav.noteId === n.id ? 'on' : ''} onClick={() => go({ tab: 'memos', noteId: n.id })}>
                    <NotebookPen className="ico" size={15} />
                    <span className="label">{n.name}</span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
      {nav.tab === 'grupos' && (
        <>
          {nameInput('grupo', tr('Group name, then Enter', 'Nombre del grupo y Enter'), createSet) ?? (
            <button className="ghost add" onClick={() => startNaming('grupo')}>
              <Plus size={15} /> {tr('Group', 'Grupo')}
            </button>
          )}
          <ul className="list">
            {Object.values(p.sets)
              .filter((s) => !f || s.name.toLowerCase().includes(f))
              .map((s) => (
                <li key={s.id}>
                  <button className={nav.setId === s.id ? 'on' : ''} onClick={() => go({ tab: 'grupos', setId: s.id })}>
                    <Layers className="ico" size={15} />
                    <span className="label">{s.name}</span>
                    <span className="n">{s.codeIds.length + s.sourceIds.length + s.noteIds.length}</span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
      {nav.tab === 'redes' && (
        <>
          {nameInput('red', tr('Network name, then Enter', 'Nombre de la red y Enter'), (name) => createGraph(name)) ?? (
            <button className="ghost add" onClick={() => startNaming('red')}>
              <Plus size={15} /> {tr('Network', 'Red')}
            </button>
          )}
          <ul className="list">
            {Object.values(p.graphs)
              .filter((g) => !f || g.name.toLowerCase().includes(f))
              .sort((a, b) => a.name.localeCompare(b.name, locale))
              .map((g) => (
                <li key={g.id}>
                  <button className={nav.graphId === g.id ? 'on' : ''} onClick={() => go({ tab: 'redes', graphId: g.id })}>
                    <Waypoints className="ico" size={15} />
                    <span className="label">{g.name}</span>
                    <span className="n">{g.vertices.length}</span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      )}
    </aside>
  )

  const main = () => {
    switch (nav.tab) {
      case 'documentos':
        if (nav.add) return <AddDocuments p={p} edit={edit} go={go} storeFile={storeFile} takeFiles={takeFiles} />
        if (nav.sourceId && p.sources[nav.sourceId])
          return <DocumentView project={p} archive={archive} source={p.sources[nav.sourceId]} activeSelectionId={nav.selectionId} reveal={nav.at} go={go} edit={edit} />
        return <Empty text={p.sourceOrder.length ? tr('Choose a document from the list.', 'Elige un documento de la lista.') : tr('This project has no documents yet. Add them with “+ Document”.', 'Este proyecto aún no tiene documentos. Agrégalos con «+ Documento».')} />
      case 'codigos':
        if (nav.codeId && p.codes[nav.codeId])
          return (
            <CodeView
              key={nav.codeId}
              p={p}
              code={p.codes[nav.codeId]}
              byCode={byCode}
              go={go}
              edit={edit}
              onNewChild={(name) => createCode(name, nav.codeId)}
              onNewMemo={() => createMemo(nav.codeId)}
              onNetwork={(ids) => createGraph(p.codes[nav.codeId!].name, ids)}
            />
          )
        return (
          <Empty
            text={
              p.rootCodeIds.length
                ? tr('Choose a code from the list.', 'Elige un código de la lista.')
                : tr('This project has no codes yet. Create them with “+ Code” or directly when you select text in a document.', 'Este proyecto aún no tiene códigos. Créalos con «+ Código» o directamente al seleccionar texto en un documento.')
            }
          />
        )
      case 'memos':
        if (nav.noteId && p.notes[nav.noteId]) return <MemoView key={nav.noteId} p={p} noteId={nav.noteId} go={go} edit={edit} />
        return Object.keys(p.notes).length ? (
          <Empty text={tr('Choose a memo from the list.', 'Elige un memo de la lista.')} />
        ) : (
          <Empty
            text={tr('Memos are your analysis notes: ideas, questions, decisions. They can be linked to codes, quotes and documents.', 'Los memos son tus notas de análisis: ideas, dudas, decisiones. Se pueden enlazar a códigos, citas y documentos.')}
            actions={[{ label: tr('Write a memo', 'Escribir un memo'), primary: true, onClick: () => createMemo() }]}
          />
        )
      case 'grupos':
        if (nav.setId && p.sets[nav.setId]) return <SetView p={p} setId={nav.setId} go={go} edit={edit} />
        return (
          <Empty
            text={tr('Groups bring together documents (e.g. “Rural teachers”) or codes (e.g. “Emotions”). Use them to filter and compare in Analysis.', 'Los grupos juntan documentos (p. ej. «Docentes rurales») o códigos (p. ej. «Emociones»). Sirven para filtrar y comparar en Análisis.')}
            actions={[{ label: tr('Create a group', 'Crear un grupo'), primary: true, onClick: () => startNaming('grupo') }]}
          />
        )
      case 'redes':
        if (nav.graphId && p.graphs[nav.graphId]) return <NetworkView key={nav.graphId} p={p} graphId={nav.graphId} byCode={byCode} go={go} edit={edit} />
        return (
          <Empty
            text={tr('A network is a map of your codes: you arrange them in space and draw how they relate (“causes”, “is part of”…). It helps you think through the theory and exports as a figure for the thesis.', 'Una red es un mapa de tus códigos: los ordenas en el espacio y dibujas cómo se relacionan («es causa de», «es parte de»…). Sirve para pensar la teoría y sale como figura para la tesis.')}
            actions={[
              { label: tr('Create a network', 'Crear una red'), primary: true, onClick: () => startNaming('red') },
              ...(topCodes.length >= 2
                ? [{ label: tr(`Start with the ${topCodes.length} most used codes`, `Empezar con los ${topCodes.length} códigos más usados`), onClick: () => createGraph(tr('Main codes', 'Códigos principales'), topCodes) }]
                : []),
            ]}
          />
        )
      default:
        return null
    }
  }

  return (
    <div className="explorer">
      <header className="topbar">
        <div className="crumbs">
          <button className="crumb home"
            onClick={() => {
              window.history.pushState(null, '')
              onClose()
            }}
            title={tr('Back to my projects', 'Volver a mis proyectos')}>
            <Logo size={22} />
            <span className="crumb-label">{tr('Projects', 'Proyectos')}</span>
          </button>
          <ChevronRight size={14} className="crumb-sep" />
          <button className="crumb proj" onClick={() => go({ tab: 'resumen' })} title={tr(`${p.name} · project overview`, `${p.name} · portada del proyecto`)}>
            {p.name}
          </button>
        </div>
        <nav className="tabs">
          {tabs.map((t) => (
            <button key={t.id} className={nav.tab === t.id ? 'on' : ''} onClick={() => go({ tab: t.id } as Nav)} title={t.label} aria-label={t.label}>
              <t.icon size={15} />
              <span className="tab-label">{t.label}</span>
              {t.n !== undefined && <span className="n">{t.n.toLocaleString(locale)}</span>}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <button className="search-btn" onClick={() => setPalette(true)} title={tr(`Search documents, codes, quotes and actions (${MOD}K)`, `Buscar documentos, códigos, citas y acciones (${MOD}K)`)}>
            <Search size={14} />
            <span>{tr('Search', 'Buscar')}</span>
            <kbd>{MOD}K</kbd>
          </button>
          <CoderMenu p={p} current={coder} onChoose={setCoder} run={session.run} openSignal={openCoder} />
          <div className="session">
            <button className="icon-btn" onClick={session.undo} disabled={!session.canUndo} title={session.canUndo ? tr(`Undo: ${session.canUndo} (${MOD}Z)`, `Deshacer: ${session.canUndo} (${MOD}Z)`) : tr('Nothing to undo', 'Nada que deshacer')} aria-label={tr('Undo', 'Deshacer')}>
              <Undo2 size={16} />
            </button>
            <button className="icon-btn" onClick={session.redo} disabled={!session.canRedo} title={session.canRedo ? tr(`Redo: ${session.canRedo} (${SHIFT_MOD}Z)`, `Rehacer: ${session.canRedo} (${SHIFT_MOD}Z)`) : tr('Nothing to redo', 'Nada que rehacer')} aria-label={tr('Redo', 'Rehacer')}>
              <Redo2 size={16} />
            </button>
          </div>
          <SaveIndicator status={session.status} />
          <ReportButton />
          <LangToggle />
          <ThemeToggle />
          <TopMore />
          <ExportMenu project={p} archive={archive} beforeExport={session.flush} onReports={() => go({ tab: 'analisis', view: 'informes' })} run={session.run} onSaved={diskCopy.saved} openSignal={openExport} />
        </div>
      </header>
      <DiskCopyReminder api={diskCopy} project={p} archive={archive} beforeExport={session.flush} />

      {nav.tab === 'resumen' ? (
        <div className="scroll">
          <Overview p={p} go={go} edit={edit} justImported={fresh} backups={backups} section={nav.section} />
        </div>
      ) : nav.tab === 'equivalencias' ? (
        <div className="scroll">
          <Equivalences focus={nav.focus} onOpen={openEquivalence} />
        </div>
      ) : nav.tab === 'analisis' ? (
        <div className="scroll">
          <Analysis p={p} go={go} edit={edit} view={nav.view} filter={nav.filter} term={nav.term} history={history} storeFile={storeFile} />
        </div>
      ) : (
        <div className="body">
          {sidebar}
          <main className="main">{main()}</main>
        </div>
      )}

      {palette && (
        <CommandPalette
          p={p}
          go={go}
          onClose={() => setPalette(false)}
          onEquivalence={openEquivalence}
          actions={{
            newCode: () => {
              go({ tab: 'codigos' })
              startNaming('codigo')
            },
            newMemo: () => createMemo(),
            newGroup: () => {
              go({ tab: 'grupos' })
              startNaming('grupo')
            },
            newNetwork: () => {
              go({ tab: 'redes' })
              startNaming('red')
            },
          }}
        />
      )}
    </div>
  )
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status.state === 'guardando')
    return (
      <span className="save">
        <LoaderCircle size={14} className="spin" /> {tr('Saving', 'Guardando')}
      </span>
    )
  if (status.state === 'error')
    return (
      <span className="save bad" title={status.message}>
        <CircleAlert size={14} /> {tr('Could not save · reload the page', 'No se pudo guardar · recarga la página')}
      </span>
    )
  return (
    <span className="save ok" title={status.at ? tr(`Last change saved at ${status.at.toLocaleTimeString(locale)}`, `Último cambio guardado a las ${status.at.toLocaleTimeString(locale)}`) : tr('Everything is saved on this computer', 'Todo está guardado en este computador')}>
      <Check size={14} />
      <span className="save-text">{tr('Saved', 'Guardado')}</span>
    </span>
  )
}

/** Empty screen with its explanation and, if any, the buttons to start right there (not just "use + X"). */
function Empty({ text, actions = [] }: { text: string; actions?: { label: string; onClick: () => void; primary?: boolean }[] }) {
  return (
    <div className="empty">
      <div className="empty-body">
        <p>{text}</p>
        {actions.length > 0 && (
          <div className="empty-actions">
            {actions.map((a) => (
              <button key={a.label} className={a.primary ? 'primary' : 'ghost'} onClick={a.onClick}>
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
