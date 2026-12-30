// A quote with a little of the text around it, to read it without opening the document.
// Quote first: at most one dimmed sentence before and after; "More context" shows several paragraphs.

import { ArrowUpRight, ChevronsDownUp, ChevronsUpDown, FileText } from 'lucide-react'
import { memo, useState, type ReactNode } from 'react'
import { quoteRefs } from '../analysis/quoteRefs.ts'
import type { Anchor, Project, Selection } from '../qdpx/model.ts'
import { codeColor, codesOf, formatMs } from './helpers.ts'
import { MemoChips } from './MemoChips.tsx'
import type { Go } from './nav.ts'
import { useProjectImage } from './projectMedia.ts'
import { hasMoreContext, quoteContext } from './quoteContext.ts'
import './quoteCard.css'
import { tr } from '../i18n.ts'

/**
 * Redraws only if something of its own changes (project, quote, code): typing in a filter does not redraw hundreds
 * of cards.
 */
export const QuoteInContext = memo(function QuoteInContext({
  p,
  sel,
  go,
  highlightCode,
  showSource,
}: {
  p: Project
  sel: Selection
  go: Go
  /** code that is not repeated in "Also" (the one being viewed) */
  highlightCode?: string
  /** show the document name (when the list is not grouped by document) */
  showSource?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const src = p.sources[sel.sourceId]
  const a = sel.anchor
  const ref = quoteRefs(p)(sel)
  const codes = codesOf(p, sel)
  const others = codes.filter((c) => c.id !== highlightCode)
  const tint = p.codes[highlightCode ?? ''] ?? codes[0]
  const open = () => go({ tab: 'documentos', sourceId: sel.sourceId, selectionId: sel.id })

  const full =
    a.kind === 'text' ? src?.text : a.kind === 'transcript' ? src?.transcripts.find((t) => t.id === a.transcriptId)?.text : undefined
  let canExpand = false
  let body: ReactNode = <p className="qcard-text">{sel.name || tr('(no text)', '(sin texto)')}</p>
  if (full && (a.kind === 'text' || a.kind === 'transcript')) {
    const ctx = quoteContext(full, a.start, a.end, expanded)
    canExpand = expanded || hasMoreContext(full, a.start, a.end)
    body = (
      <p className={`qcard-text${expanded ? ' expanded' : ''}`}>
        {ctx.before && <span className="qcard-ctx">{ctx.before}</span>}
        <span className="qcard-quote">{ctx.quote}</span>
        {ctx.after && <span className="qcard-ctx">{ctx.after}</span>}
      </p>
    )
  } else if (a.kind === 'av') {
    body = (
      <p className="qcard-text">
        <span className="qcard-time">
          {formatMs(a.beginMs)} – {formatMs(a.endMs)}
        </span>
        {sel.name && <span className="qcard-quote plain"> {sel.name}</span>}
      </p>
    )
  } else if (a.kind === 'picture') {
    body = (
      <div className="qcard-region">
        <RegionCrop entry={src?.mediaFile?.status === 'ok' ? src.mediaFile.zipEntry : undefined} anchor={a} />
        <p className="qcard-text">
          <span className="qcard-time">{tr('Image', 'Imagen')}</span>
          {sel.name && <span className="qcard-quote plain"> {sel.name}</span>}
        </p>
      </div>
    )
  } else if (a.kind === 'pdf') {
    body = (
      <p className="qcard-text">
        <span className="qcard-time">{tr('Page', 'Página')} {a.page + 1}</span>
        {sel.name && <span className="qcard-quote plain"> {sel.name}</span>}
      </p>
    )
  } else if (a.kind === 'whole') {
    body = <p className="qcard-text qcard-ctx">{tr('Whole document', 'Documento completo')}</p>
  }

  return (
    <article
      className="qcard"
      style={tint ? { ['--c' as string]: codeColor(tint) } : undefined}
      onClick={() => {
        // Selecting text to copy the quote must not take you away from here.
        if (window.getSelection()?.toString()) return
        open()
      }}
    >
      {body}
      {sel.description && <p className="qcard-comment">{sel.description}</p>}
      <MemoChips p={p} ids={sel.noteIds} go={go} />
      <footer className="qcard-meta">
        {ref && (
          <span className="qcard-ref" title={tr(`Quote ${ref}. The number never changes: use it to cite the quote`, `Cita ${ref}. El número no cambia: sirve para citarla`)}>
            {ref}
          </span>
        )}
        {showSource && (
          <span className="qcard-source" title={src?.name}>
            <FileText size={13} />
            <span>{src?.name ?? tr('Document', 'Documento')}</span>
          </span>
        )}
        {others.length > 0 && (
          <span className="qcard-codes">
            {highlightCode && <span className="qcard-also">{tr('Also', 'También')}</span>}
            {others.map((c) => (
              <span key={c.id} className="code-chip static" style={{ ['--c' as string]: codeColor(c) }}>
                {c.name}
              </span>
            ))}
          </span>
        )}
        <span className="qcard-actions">
          {canExpand && (
            <button
              className="qcard-action"
              aria-expanded={expanded}
              onClick={(e) => {
                e.stopPropagation()
                setExpanded((x) => !x)
              }}
            >
              {expanded ? <ChevronsDownUp size={13} /> : <ChevronsUpDown size={13} />}
              {expanded ? tr('Less context', 'Menos contexto') : tr('More context', 'Más contexto')}
            </button>
          )}
          <button
            className="qcard-action"
            onClick={(e) => {
              e.stopPropagation()
              open()
            }}
          >
            {tr('Open in document', 'Abrir en el documento')}
            <ArrowUpRight size={13} />
          </button>
        </span>
      </footer>
    </article>
  )
})

/**
 * Crop of the image region, to scale (at most 168 × 96 px, in a fixed-width space so the names stay aligned);
 * nothing while loading or if there is no file.
 */
function RegionCrop({ entry, anchor: a }: { entry: string | undefined; anchor: Extract<Anchor, { kind: 'picture' }> }) {
  const img = useProjectImage(entry)
  const w = Math.abs(a.x2 - a.x1)
  const h = Math.abs(a.y2 - a.y1)
  if (!img || !w || !h) return null
  const k = Math.min(168 / w, 96 / h)
  return (
    <span className="qcard-crop-slot">
      <span
        className="qcard-crop"
        role="img"
        aria-label={tr('Image region', 'Región de la imagen')}
        style={{
          width: Math.round(w * k),
          height: Math.round(h * k),
          backgroundImage: `url("${img.url}")`,
          backgroundSize: `${img.width * k}px ${img.height * k}px`,
          backgroundPosition: `${-Math.min(a.x1, a.x2) * k}px ${-Math.min(a.y1, a.y2) * k}px`,
        }}
      />
    </span>
  )
}
