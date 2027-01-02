// Open project: top bar with the four steps of a study, and the chosen screen. What is not one of the steps (labels,
// memos, networks, analysis, exporting…) is under “More”.

import { ChartColumn, Check, ChevronRight, CircleAlert, Download, FolderClosed, LoaderCircle, NotebookPen, Plus, Redo2, Search, Tags, Undo2, UserRound, Waypoints, Layers, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { onePerPassage } from '../analysis/passages.ts'
import type { Archive } from '../qdpx/model.ts'
import { cmdCreateCode, cmdCreateMemo, cmdCreateSet, makeCode, makeSet } from '../store/commands.ts'
import { cmdCreateGraph } from '../store/network.ts'
import type { SaveStatus, Session } from '../store/session.ts'
import { Logo, useSettingsItems } from './chrome.tsx'
import { Analysis } from './analysis/Analysis.tsx'
import type { HistoryLoader } from './analysis/HistoryView.tsx'
import type { BackupsApi } from './Backups.tsx'
import { CodeTree } from './codes/CodeTree.tsx'
import { useCurrentCoder } from './coder.ts'
import { CoderMenu } from './CoderMenu.tsx'
import { CodeView } from './codes/CodeView.tsx'
import { AddDocuments } from './document/AddDocuments.tsx'
import { DocumentView } from './document/DocumentView.tsx'
import { MoreMenu, type MoreItem } from './document/MoreMenu.tsx'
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
import { MOD } from './keys.ts'
import { ANALYSIS_VIEWS, MAIN_TABS, remember, TAB_LABEL, visited, type Go, type Nav } from './nav.ts'
import { exportChapter } from './study/exportChapter.ts'
import { Overview } from './Overview.tsx'
import { ChapterView } from './study/ChapterView.tsx'
import { FindingsView } from './study/FindingsView.tsx'
import { Frame, Material } from './study/parts.tsx'
import { QuestionView } from './study/QuestionView.tsx'
import { SearchView } from './study/SearchView.tsx'
import { setReportContext } from '../diagnostics/capture.ts'
import { findingsOf, plainNotes, questionOf } from '../store/study.ts'
import { locale, tr } from '../i18n.ts'
import { NAME } from '../brand.ts'

export type { Go, Nav } from './nav.ts'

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
  /** just imported or created */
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
    if (questionOf(p) || p.report.kind === 'nuevo') return { tab: 'pregunta' }
    // Brought from another program: first its import report; later, its documents.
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
  /** the last place visited in each step, to come back to it */
  const last = useRef<{ documentos?: string; hallazgos?: string }>({})
  /** where the search was opened from */
  const beforeSearch = useRef<Nav>({ tab: 'pregunta' })
  useEffect(() => {
    if (nav.tab !== 'buscar') beforeSearch.current = nav
    if (nav.tab === 'documentos' && nav.sourceId) last.current.documentos = nav.sourceId
    if (nav.tab === 'hallazgos' && nav.findingId) last.current.hallazgos = nav.findingId
  }, [nav])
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
      if (n.tab === 'documentos' && !n.sourceId && !n.add) {
        const sourceId = last.current.documentos && p.sources[last.current.documentos] ? last.current.documentos : p.sourceOrder[0]
        n = sourceId ? { ...n, sourceId } : { ...n, add: true }
      }
      if (n.tab === 'hallazgos' && !n.findingId && !n.create) {
        const list = findingsOf(p)
        n = { ...n, findingId: (list.find((f) => f.id === last.current.hallazgos) ?? list[0])?.id }
      }
      if (n.tab === 'codigos' && !n.codeId) n = { ...n, codeId: p.rootCodeIds[0] }
      if (n.tab === 'memos' && !n.noteId) n = { ...n, noteId: plainNotes(p)[0]?.id }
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

  const openSearch = useCallback(() => go({ tab: 'buscar' }), [go])

  // ⌘K / Ctrl+K opens the search; also "/" outside a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
        e.preventDefault()
        openSearch()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openSearch])

  const settings = useSettingsItems()
  const inMore: { id: Nav['tab']; icon: LucideIcon; hint?: string }[] = [
    { id: 'codigos', icon: Tags, hint: tr('Their list, definitions and phrases', 'Su lista, sus definiciones y sus frases') },
    { id: 'memos', icon: NotebookPen },
    { id: 'analisis', icon: ChartColumn, hint: tr('Tables, words, agreement and reports', 'Tablas, palabras, acuerdo e informes') },
    { id: 'redes', icon: Waypoints },
    { id: 'grupos', icon: Layers },
    { id: 'resumen', icon: FolderClosed },
  ]
  const currentMore = nav.tab === 'equivalencias' || inMore.some((x) => x.id === nav.tab) ? TAB_LABEL[nav.tab] : undefined
  const moreItems: MoreItem[] = [
    ...inMore.map((x): MoreItem => ({ label: TAB_LABEL[x.id], icon: x.icon, hint: x.hint, current: nav.tab === x.id, onSelect: () => go({ tab: x.id } as Nav) })),
    { label: tr('Export…', 'Exportar…'), icon: Download, separated: true, hint: tr('A copy for ATLAS.ti, NVivo or MAXQDA', 'Una copia para ATLAS.ti, NVivo o MAXQDA'), onSelect: () => setOpenExport((n) => n + 1) },
    { label: coder && p.users[coder] ? tr(`Working as ${p.users[coder].name}`, `Trabajas como ${p.users[coder].name}`) : tr('Who is coding?', '¿Quién codifica?'), icon: UserRound, onSelect: () => setOpenCoder((n) => n + 1) },
    ...(session.canRedo ? [{ label: tr('Redo', 'Rehacer'), hint: session.canRedo, icon: Redo2, onSelect: session.redo }] : []),
    ...settings.items,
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
            {plainNotes(p)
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

  /** The four steps and the search, each with its own columns. */
  const study = () => {
    switch (nav.tab) {
      case 'pregunta':
        return <QuestionView p={p} go={go} edit={edit} />
      case 'documentos':
        if (!nav.add && nav.sourceId && p.sources[nav.sourceId])
          return <DocumentView key={nav.sourceId} project={p} archive={archive} source={p.sources[nav.sourceId]} activeSelectionId={nav.selectionId} reveal={nav.at} go={go} edit={edit} />
        return (
          <Frame left={<Material p={p} go={go} adding />} leftLabel={tr('Interviews and files', 'Entrevistas y archivos')}>
            <AddDocuments p={p} edit={edit} go={go} storeFile={storeFile} takeFiles={takeFiles} />
          </Frame>
        )
      case 'hallazgos':
        return <FindingsView p={p} go={go} edit={edit} findingId={nav.findingId} create={nav.create} />
      case 'escribir':
        return <ChapterView p={p} go={go} edit={edit} part={nav.part} />
      case 'buscar':
        return <SearchView p={p} go={go} initial={nav.q ?? ''} onClose={() => go(beforeSearch.current)} onEquivalence={openEquivalence} actions={searchActions} />
      default:
        return null
    }
  }
  const searchActions = {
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
  }

  const main = () => {
    switch (nav.tab) {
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
        return plainNotes(p).length ? (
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
        <nav className="tabs" aria-label={tr('Steps of the study', 'Pasos del estudio')}>
          {MAIN_TABS.map((t) => (
            <button key={t} className={nav.tab === t ? 'on' : ''} aria-current={nav.tab === t ? 'page' : undefined} onClick={() => go({ tab: t })}>
              {TAB_LABEL[t]}
            </button>
          ))}
        </nav>
        <div className="top-actions">
          <button className={`icon-btn${nav.tab === 'buscar' ? ' on' : ''}`} onClick={openSearch} title={tr(`Search (${MOD}K)`, `Buscar (${MOD}K)`)} aria-label={tr('Search', 'Buscar')}>
            <Search size={17} />
          </button>
          <button className="icon-btn" onClick={session.undo} disabled={!session.canUndo} title={session.canUndo ? tr(`Undo: ${session.canUndo} (${MOD}Z)`, `Deshacer: ${session.canUndo} (${MOD}Z)`) : tr('Nothing to undo', 'Nada que deshacer')} aria-label={tr('Undo', 'Deshacer')}>
            <Undo2 size={17} />
          </button>
          <SaveIndicator status={session.status} />
          <div className={`more-anchor${settings.unseen ? ' has-dot' : ''}`}>
            <MoreMenu text={currentMore ?? tr('More', 'Más')} on={!!currentMore} label={currentMore ? tr(`More options. You are in ${currentMore}`, `Más opciones. Estás en ${currentMore}`) : tr('More options', 'Más opciones')} items={moreItems} />
            <CoderMenu p={p} current={coder} onChoose={setCoder} run={session.run} openSignal={openCoder} />
            <ExportMenu project={p} archive={archive} beforeExport={session.flush} onReports={() => go({ tab: 'analisis', view: 'informes' })} run={session.run} onSaved={diskCopy.saved} openSignal={openExport} />
          </div>
          {nav.tab === 'escribir' && (
            <button className="primary word-btn" onClick={() => void exportChapter(p)}>
              {tr('Save as Word', 'Pasar a Word')}
            </button>
          )}
        </div>
      </header>
      <DiskCopyReminder api={diskCopy} project={p} archive={archive} beforeExport={session.flush} />

      {study() ?? (nav.tab === 'resumen' ? (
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
      ))}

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
