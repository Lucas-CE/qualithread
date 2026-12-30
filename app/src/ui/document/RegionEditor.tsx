// Editable active region: dragging the body moves it; the handles on corners and edges change its size. With the focus
// on it, the arrows move it and Option/Alt + arrows change its size (Shift: by 10); a burst of keys is saved as a
// single change. It is also used for the new region made with the keyboard (N key): there Enter takes it to the code
// toolbar and Esc discards it. It works in fractions of the container (0–1), so it serves both PDF pages (px) and
// images (%).
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { tr } from '../../i18n.ts'
import type { Rect } from './pdfRegions.ts'
import { useKeyBurst } from './keyBurst.ts'
import { DRAFT_KEYS_HINT, draftAction, dragRect, nudgeRect, REGION_KEYS_HINT, regionNudge, stepFrac, type Edge, type EditMode } from './regionDraw.ts'

const HANDLES: Edge[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
const MIN_PX = 6
const MODIFIERS = new Set(['Shift', 'Alt', 'Control', 'Meta'])

// `last` keeps the last rectangle: on release it cannot be read from the state, which may not have updated yet.
type Drag = { mode: EditMode; edge?: Edge; x: number; y: number; start: Rect; cw: number; ch: number; moved: boolean; last?: Rect }

export function RegionEditor({
  frac,
  unit,
  color,
  name,
  title,
  tag,
  selId,
  onCommit,
  draft,
}: {
  frac: Rect
  /** one unit of the region (PDF point, image pixel) as a fraction of the container: the step of the arrows */
  unit: { x: number; y: number }
  color: string
  /** name of the quote, for the screen reader */
  name: string
  title: string
  tag?: string
  selId: string
  onCommit: (r: Rect, mode: EditMode) => void
  /**
   * new region, not saved yet: takes the focus when it appears; Enter codes it (with its rectangle) and Esc discards
   * it
   */
  draft?: { onEnter: (r: Rect) => void; onCancel: () => void }
}) {
  const drag = useRef<Drag | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState<Rect | null>(null)
  const [keyed, burst] = useKeyBurst<{ rect: Rect; mode: EditMode }>((k) => onCommit(k.rect, k.mode))
  const r = live ?? keyed?.rect ?? frac

  // Just selected with a click on the page, the focus was left nowhere (the region's button was replaced by this
  // editor): it is brought here so that the arrows work right away. If it was somewhere else (the quote list, a
  // field), it is not taken away. The new region was made with the keyboard: the focus always goes to it.
  useEffect(() => {
    const now = document.activeElement
    if (draft || !now || now === document.body) rootRef.current?.focus({ preventScroll: true })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const act = draft && draftAction(e.key)
    if (draft && act) {
      e.preventDefault()
      e.stopPropagation()
      const now = burst.current?.rect ?? frac
      burst.cancel() // what was adjusted in the middle of a burst is not saved separately: it goes whole into the new region
      if (act === 'code') draft.onEnter(now)
      else draft.onCancel()
      return
    }
    if (e.key === 'Escape' && burst.cancel()) {
      e.stopPropagation() // Esc undoes the unsaved burst; it closes nothing else
      return
    }
    if (MODIFIERS.has(e.key)) return // pressing Shift or Option in the middle of a burst does not break it
    const n = regionNudge(e.key, { shift: e.shiftKey, alt: e.altKey, meta: e.metaKey, ctrl: e.ctrlKey })
    if (!n) {
      burst.flush() // another key (e.g. ⌘Z): what was adjusted is saved first
      return
    }
    e.preventDefault() // without scrolling the page
    const container = e.currentTarget.parentElement
    if (!container || drag.current) return
    const cw = container.clientWidth
    const ch = container.clientHeight
    if (!cw || !ch) return
    const step = { x: stepFrac(unit.x, cw), y: stepFrac(unit.y, ch) }
    const min = { w: Math.max(MIN_PX / cw, step.x), h: Math.max(MIN_PX / ch, step.y) }
    const prev = burst.current
    const rect = nudgeRect(prev?.rect ?? frac, n, step, min)
    // If the size changed during the burst, it is saved as a resize (moving does not touch the size).
    burst.push({ rect, mode: prev?.mode === 'resize' || n.mode === 'resize' ? 'resize' : 'move' })
  }

  const begin = (e: PointerEvent<HTMLElement>, mode: EditMode, edge?: Edge) => {
    if (e.button !== 0) return
    e.stopPropagation() // so the page does not start drawing a new region
    e.preventDefault()
    const root = e.currentTarget.closest<HTMLElement>('.region-editor')
    const container = root?.parentElement
    if (!root || !container) return
    burst.flush()
    root.focus({ preventScroll: true })
    const box = container.getBoundingClientRect()
    drag.current = { mode, edge, x: e.clientX, y: e.clientY, start: frac, cw: box.width, ch: box.height, moved: false }
    root.setPointerCapture(e.pointerId)
  }
  const move = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.x) / d.cw
    const dy = (e.clientY - d.y) / d.ch
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 3) return
    d.moved = true
    d.last = dragRect(d.start, d.mode, d.edge, dx, dy, MIN_PX / d.cw, MIN_PX / d.ch)
    setLive(d.last)
  }
  const end = (e: PointerEvent<HTMLElement>, commit: boolean) => {
    const d = drag.current
    drag.current = null
    const el = e.currentTarget
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    if (d?.moved && commit && d.last) onCommit(d.last, d.mode)
    setLive(null)
  }

  return (
    <div
      ref={rootRef}
      className={`region active region-editor${draft ? ' region-new' : ''}${live ? ' dragging' : ''}`}
      data-sel={selId}
      title={`${title}\n${draft ? DRAFT_KEYS_HINT : REGION_KEYS_HINT}`}
      tabIndex={0}
      role="group"
      aria-roledescription={draft ? tr('new region', 'región nueva') : tr('editable region', 'región editable')}
      aria-label={draft ? tr(`New region, not saved. ${DRAFT_KEYS_HINT}`, `Región nueva, sin guardar. ${DRAFT_KEYS_HINT}`) : tr(`Region “${name || 'unnamed'}”. ${REGION_KEYS_HINT}`, `Región «${name || 'sin nombre'}». ${REGION_KEYS_HINT}`)}
      aria-keyshortcuts={`ArrowLeft ArrowRight ArrowUp ArrowDown Shift+ArrowLeft Shift+ArrowRight Shift+ArrowUp Shift+ArrowDown Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown${draft ? ' Enter Escape' : ''}`}
      onKeyDown={onKeyDown}
      onBlur={() => burst.flush()}
      style={{
        left: `${r.left * 100}%`,
        top: `${r.top * 100}%`,
        width: `${r.width * 100}%`,
        height: `${r.height * 100}%`,
        ['--c' as string]: color,
      }}
      onPointerDown={(e) => begin(e, 'move')}
      onPointerMove={move}
      onPointerUp={(e) => end(e, true)}
      onPointerCancel={(e) => end(e, false)}
    >
      {tag && !live && !keyed && <span className="region-tag">{tag}</span>}
      {HANDLES.map((h) => (
        <span key={h} className={`handle ${h}`} onPointerDown={(e) => begin(e, 'resize', h)} aria-hidden />
      ))}
    </div>
  )
}
