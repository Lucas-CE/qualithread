// Shows a PDF page by page (pdf.js) with the region quotes drawn on top. Pages are drawn only when they are near the
// view, so a long PDF does not fill the memory. A new region is marked by dragging or with the N key (it appears on
// the page that is most visible and is adjusted with the arrows before coding it).
import { Minus, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist'
import { tr } from '../../i18n.ts'
import type { Anchor, Archive, FileRef, Project, Selection } from '../../qdpx/model.ts'
import { codesOf, plural, selectionColor } from '../helpers.ts'
import { loadPdfjs, PDF_OPTIONS, pdfErrorMessage } from './pdfjs.ts'
import { pdfQuoteName } from '../../store/commands.ts'
import { anchorFromRect, keepSize, namedAfterText, regionRect, textInRegion, type PdfAnchor, type PdfTextItem, type Rect } from './pdfRegions.ts'
import { TouchMark } from './TouchMark.tsx'
import { newRegionRect, useNewRegionKey, useRegionDraw, visiblePart, type EditMode } from './regionDraw.ts'
import { RegionEditor } from './RegionEditor.tsx'

/**
 * Region just drawn, waiting for codes: its anchor, the text it covers and where it ended up on screen. `kb`: it was
 * made with the keyboard (the code toolbar takes the focus).
 */
export type RegionDraft = { anchor: Anchor; text: string; screen: DOMRect; kb?: boolean }

/** New region made with the keyboard, before coding it: its page, its rectangle and a counter (for the focus). */
type KeyDraft = { page: number; rect: Rect; n: number }

type Loaded = { pages: PDFPageProxy[] } | { error: string }

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]
const GAP = 12 // gap between pages and margin of the area (px)

/** Opens the file's PDF. The component is mounted with key = file, so there is no need to reset the state. */
function usePdf(archive: Archive, file: FileRef): Loaded | undefined {
  const [loaded, setLoaded] = useState<Loaded>()
  useEffect(() => {
    let task: PDFDocumentLoadingTask | undefined
    let cancelled = false
    ;(async () => {
      try {
        const [lib, bytes] = await Promise.all([loadPdfjs(), archive.read(file.zipEntry!)])
        if (cancelled) return
        // pdf.js keeps the buffer (it passes it to its worker): it is given a copy.
        task = lib.getDocument({ data: bytes.slice(), ...PDF_OPTIONS })
        const doc = await task.promise
        const pages = await Promise.all(Array.from({ length: doc.numPages }, (_, i) => doc.getPage(i + 1)))
        if (!cancelled) setLoaded({ pages })
      } catch (e) {
        if (!cancelled) setLoaded({ error: pdfErrorMessage(e) })
      }
    })()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [archive, file])
  return loaded
}

export function PdfWithRegions({
  archive,
  file,
  openUrl,
  sels,
  p,
  activeId,
  onPick,
  pending,
  onDraw,
  onEdit,
}: {
  archive: Archive
  file: FileRef
  openUrl?: string
  sels: Selection[]
  p: Project
  activeId?: string
  onPick: (id: string) => void
  /** drawn region that is not a quote yet (shown dashed) */
  pending?: PdfAnchor
  onDraw: (d: RegionDraft) => void
  /** the active region was moved or resized (name: new name if the quote was named after its text) */
  onEdit: (id: string, anchor: PdfAnchor, name?: string) => void
}) {
  const loaded = usePdf(archive, file)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [armed, setArmed] = useState(false)
  const [avail, setAvail] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [current, setCurrent] = useState(1)
  const keepRatio = useRef<number | null>(null)
  const [keyDraft, setKeyDraft] = useState<KeyDraft | null>(null)

  // Available width: the pages fit to it (100% zoom = width of the area).
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setAvail(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [loaded])

  const pages = loaded && 'pages' in loaded ? loaded.pages : []
  const byPage = useMemo(() => {
    const m = new Map<number, Selection[]>()
    for (const s of sels) {
      if (s.anchor.kind !== 'pdf') continue
      m.set(s.anchor.page, [...(m.get(s.anchor.page) ?? []), s])
    }
    return m
  }, [sels])
  const outside = sels.filter((s) => s.anchor.kind === 'pdf' && (s.anchor.page < 0 || s.anchor.page >= pages.length))

  const setZoomKeeping = (z: number) => {
    const el = scrollRef.current
    if (el && el.scrollHeight > 0) keepRatio.current = el.scrollTop / el.scrollHeight
    setZoom(z)
  }
  // When the zoom changes, stay at the same point of the document.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el && keepRatio.current !== null) {
      el.scrollTop = keepRatio.current * el.scrollHeight
      keepRatio.current = null
    }
  }, [zoom])

  // When a quote is chosen (here or in the list), bring its region into view.
  useEffect(() => {
    if (!activeId || !pages.length) return
    const el = scrollRef.current?.querySelector(`[data-sel="${CSS.escape(activeId)}"]`)
    el?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' })
  }, [activeId, pages.length])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const mark = el.scrollTop + el.clientHeight / 3
    let n = 1
    for (const pg of el.querySelectorAll<HTMLElement>('.pdf-page')) {
      if (pg.offsetTop <= mark) n = Number(pg.dataset.page)
      else break
    }
    setCurrent(n)
  }

  // N key: new region in the center of the visible part of the most visible page (not while another one is being
  // coded).
  useNewRegionKey(() => {
    let best: { el: HTMLElement; vis: Rect; area: number } | null = null
    for (const pg of scrollRef.current?.querySelectorAll<HTMLElement>('.pdf-page') ?? []) {
      const vis = visiblePart(pg)
      const area = vis ? vis.width * vis.height : 0
      if (vis && area > (best?.area ?? 0)) best = { el: pg, vis, area }
    }
    if (!best) return
    const { el, vis } = best
    const rect = newRegionRect({ width: el.clientWidth, height: el.clientHeight }, vis)
    if (rect) setKeyDraft((d) => ({ page: Number(el.dataset.page) - 1, rect, n: (d?.n ?? 0) + 1 }))
  }, pages.length > 0 && !pending)

  if (!loaded) return <p className="muted">{tr('Opening the PDF…', 'Abriendo el PDF…')}</p>
  if ('error' in loaded)
    return (
      <div className="missing">
        <strong>{loaded.error}</strong>
        {openUrl && (
          <a href={openUrl} target="_blank" rel="noreferrer">
            {tr('Open the PDF in another tab', 'Abrir el PDF en otra pestaña')}
          </a>
        )}
        <span className="muted small">{tr("The document's quotes and codes are still available in the list.", 'Las citas y códigos del documento siguen disponibles en la lista.')}</span>
      </div>
    )

  const zi = ZOOMS.indexOf(zoom)
  const byTouch = armed && !pending
  const draw = (d: RegionDraft) => {
    setArmed(false)
    setKeyDraft(null)
    onDraw(d)
  }
  const activeRegion = !!activeId && sels.some((s) => s.id === activeId && s.anchor.kind === 'pdf')
  return (
    <div className="pdfview">
      <div className="pdf-toolbar">
        <span className="muted small">
          {tr(`Page ${current} of ${pages.length}`, `Página ${current} de ${pages.length}`)}
        </span>
        <span className="muted small hint-inline">
          {keyDraft ? (
            tr(
              <>
                New region: arrows · Option/Alt: size · <kbd>Enter</kbd> code · <kbd>Esc</kbd> discard
              </>,
              <>
                Región nueva: flechas · Opción/Alt: tamaño · <kbd>Enter</kbd> codificar · <kbd>Esc</kbd> descartar
              </>,
            )
          ) : activeRegion ? (
            tr('Arrows: move the region · Option/Alt + arrows: its size', 'Flechas: mover la región · Opción/Alt + flechas: su tamaño')
          ) : (
            tr(
              <>
                Drag on the page, or press <kbd>N</kbd>, to mark a region
              </>,
              <>
                Arrastra sobre la página, o pulsa <kbd>N</kbd>, para marcar una región
              </>,
            )
          )}
        </span>
        <span className="spacer" />
        <span className="seg pdf-zoom" role="group" aria-label={tr('Zoom', 'Zoom')}>
          <button className="ghost small" disabled={zi <= 0} onClick={() => setZoomKeeping(ZOOMS[zi - 1])} aria-label={tr('Zoom out', 'Alejar')} title={tr('Zoom out', 'Alejar')}>
            <Minus size={13} />
          </button>
          <button className="ghost small zoom-value" onClick={() => setZoomKeeping(1)} title={tr('Fit to width', 'Ajustar al ancho')}>
            {tr(`${Math.round(zoom * 100)}%`, `${Math.round(zoom * 100)} %`)}
          </button>
          <button className="ghost small" disabled={zi >= ZOOMS.length - 1} onClick={() => setZoomKeeping(ZOOMS[zi + 1])} aria-label={tr('Zoom in', 'Acercar')} title={tr('Zoom in', 'Acercar')}>
            <Plus size={13} />
          </button>
        </span>
        {openUrl && (
          <a className="small pdf-open" href={openUrl} target="_blank" rel="noreferrer">
            {tr('Open separately', 'Abrir aparte')}
          </a>
        )}
      </div>
      {outside.length > 0 && (
        <p className="hint">
          {tr(
            `${plural(outside.length, 'quote')} ${outside.length === 1 ? 'points' : 'point'} to pages this PDF does not have (the file may be another version). ${outside.length === 1 ? 'It is' : 'They are'} still in the list.`,
            `${plural(outside.length, 'cita')} apunta${outside.length === 1 ? '' : 'n'} a páginas que este PDF no tiene (el archivo puede ser otra versión). Siguen en la lista.`,
          )}
        </p>
      )}
      <TouchMark armed={byTouch} onChange={setArmed} />
      <div className="pdf-scroll" ref={scrollRef} onScroll={onScroll}>
        {avail > 0 &&
          pages.map((page, i) => (
            <PdfPage
              key={i}
              page={page}
              number={i + 1}
              width={(avail - 2 * GAP) * zoom}
              root={scrollRef}
              sels={byPage.get(i) ?? []}
              p={p}
              activeId={activeId}
              onPick={onPick}
              pending={pending?.page === i ? pending : undefined}
              onDraw={draw}
              armed={byTouch}
              onEdit={onEdit}
              keyDraft={keyDraft?.page === i ? keyDraft : undefined}
              onKeyDraft={(rect) => setKeyDraft((d) => (rect && d ? { ...d, rect } : null))}
            />
          ))}
      </div>
    </div>
  )
}

function PdfPage({
  page,
  number,
  width,
  root,
  sels,
  p,
  activeId,
  onPick,
  pending,
  onDraw,
  onEdit,
  keyDraft,
  onKeyDraft,
  armed,
}: {
  page: PDFPageProxy
  number: number
  width: number
  root: RefObject<HTMLDivElement | null>
  sels: Selection[]
  p: Project
  activeId?: string
  onPick: (id: string) => void
  pending?: PdfAnchor
  onDraw: (d: RegionDraft) => void
  /** the active region was moved or resized (name: new name if the quote was named after its text) */
  onEdit: (id: string, anchor: PdfAnchor, name?: string) => void
  /** new region made with the keyboard on this page; onKeyDraft adjusts it (null: discards it) */
  keyDraft?: KeyDraft
  onKeyDraft: (rect: Rect | null) => void
  /** a finger draws instead of scrolling */
  armed: boolean
}) {
  const viewport = useMemo(() => {
    const base = page.getViewport({ scale: 1 })
    return page.getViewport({ scale: Math.max(width, 100) / base.width })
  }, [page, width])
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  // New rectangle (page px) → region waiting for codes, named after the text it covers. Used by dragging and by Enter
  // on the new keyboard region, so both end the same way.
  const finishDraw = async (r: Rect, screen: DOMRect, kb?: boolean) => {
    const anchor = anchorFromRect(r, number - 1, viewport, page.view)
    let text = ''
    try {
      text = textInRegion((await page.getTextContent()).items as PdfTextItem[], anchor, page.view)
    } catch {
      // no text (scanned PDF or error reading it): the region gets a name anyway
    }
    onDraw({ anchor, text, screen, kb })
  }
  const { handlers, live } = useRegionDraw((r, screen) => void finishDraw(r, screen), armed)
  const unit = { x: viewport.scale / viewport.width, y: viewport.scale / viewport.height }
  const enterKeyDraft = (f: Rect) => {
    const r = { left: f.left * viewport.width, top: f.top * viewport.height, width: f.width * viewport.width, height: f.height * viewport.height }
    const b = boxRef.current?.getBoundingClientRect()
    void finishDraw(r, new DOMRect((b?.left ?? 0) + r.left, (b?.top ?? 0) + r.top, r.width, r.height), true)
  }
  const pendingRect = pending ? regionRect(pending, viewport, page.view) : null

  const commitEdit = async (s: Selection, frac: Rect, mode: EditMode) => {
    const old = s.anchor as PdfAnchor
    const px = { left: frac.left * viewport.width, top: frac.top * viewport.height, width: frac.width * viewport.width, height: frac.height * viewport.height }
    let anchor = anchorFromRect(px, number - 1, viewport, page.view, 'nearest')
    if (mode === 'move') anchor = keepSize(old, anchor)
    let name: string | undefined
    try {
      // If the quote was named after the text it covered, it is now named after the text it covers now.
      const items = (await page.getTextContent()).items as PdfTextItem[]
      const before = textInRegion(items, old, page.view)
      if (before && namedAfterText(s.name, before)) {
        const after = textInRegion(items, anchor, page.view)
        if (after) name = pdfQuoteName(after)
      }
    } catch {
      // no text: the name is kept
    }
    onEdit(s.id, anchor, name)
  }

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root: root.current, rootMargin: '1200px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [root])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!near) {
      // Far from the view: release the drawing so memory does not pile up.
      canvas.width = 0
      canvas.height = 0
      return
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.floor(viewport.width * dpr)
    canvas.height = Math.floor(viewport.height * dpr)
    const task = page.render({ canvas, viewport, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] })
    task.promise.catch((e: { name?: string }) => {
      if (e?.name !== 'RenderingCancelledException') console.warn('Could not draw page', number, e)
    })
    return () => task.cancel()
  }, [near, page, viewport, number])

  return (
    <div className={`pdf-page drawable${armed ? ' armed' : ''}`} data-page={number} ref={boxRef} style={{ width: viewport.width, height: viewport.height }} {...handlers}>
      <canvas ref={canvasRef} style={{ width: viewport.width, height: viewport.height }} />
      {sels.map((s) => {
        const r = regionRect(s.anchor as PdfAnchor, viewport, page.view)
        const codes = codesOf(p, s).map((c) => c.name)
        const active = s.id === activeId
        const title = [s.name, codes.join(', ')].filter(Boolean).join(' — ')
        if (active)
          return (
            <RegionEditor
              key={s.id}
              selId={s.id}
              frac={{ left: r.left / viewport.width, top: r.top / viewport.height, width: r.width / viewport.width, height: r.height / viewport.height }}
              unit={unit}
              color={selectionColor(p, s)}
              name={s.name}
              title={title}
              tag={codes.join(' · ') || undefined}
              onCommit={(f, mode) => void commitEdit(s, f, mode)}
            />
          )
        return (
          <button
            key={s.id}
            data-sel={s.id}
            className="region"
            style={{ left: r.left, top: r.top, width: r.width, height: r.height, ['--c' as string]: selectionColor(p, s) }}
            onClick={() => onPick(s.id)}
            title={title}
          />
        )
      })}
      {keyDraft && !live && (
        <RegionEditor
          key={`nueva-${keyDraft.n}`}
          selId="__region-nueva"
          frac={keyDraft.rect}
          unit={unit}
          color="var(--accent)"
          name=""
          title={tr(`New region on page ${number}`, `Región nueva en la página ${number}`)}
          tag={tr('New · Enter: code', 'Nueva · Enter: codificar')}
          onCommit={(f) => onKeyDraft(f)}
          draft={{ onEnter: enterKeyDraft, onCancel: () => onKeyDraft(null) }}
        />
      )}
      {(live ?? pendingRect) && <div className="region draft" style={{ ...(live ?? pendingRect!) }} />}
    </div>
  )
}
