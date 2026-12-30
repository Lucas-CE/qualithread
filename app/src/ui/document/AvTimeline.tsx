// Timeline under the audio or video player: shows the segment quotes as color bars (and, faint, the transcript
// quotes), the playhead and the segment being marked. Dragging on the line marks a new segment; a click jumps to that
// time; a click on a bar selects the quote and plays it; the selected bar is adjusted by pulling its edges or dragging
// it whole, or with the keyboard (arrows; [ and ] select the start or the end), and each burst of keys is a single
// undo step. The new segment (marked with I and O or by dragging) is also adjusted with those keys before coding it;
// Enter opens the code toolbar and Esc discards it.

import { ArrowRightFromLine, ArrowRightToLine, CircleStop, Tag, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { tr } from '../../i18n.ts'
import { formatTime } from '../../qdpx/transcripts.ts'
import {
  assignLanes,
  dragSpan,
  isComplete,
  MIN_SPAN_MS,
  msToFrac,
  nextEdge,
  pxToMs,
  spanFrom,
  spanNudge,
  spanRect,
  ticks,
  type DragMode,
  type PendingSpan,
  type Span,
} from './avTimeline.ts'
import { useKeyBurst } from './keyBurst.ts'
import type { TextPick } from './HighlightedText.tsx'

export interface TimelineBar {
  /** id of the first quote in the group (those of the same segment go together) */
  key: string
  span: Span
  color: string
  title: string
}

type Rect = TextPick['rect']

const PENDING = '__tramo-nuevo'
const THRESHOLD = 4 // px before it counts as a drag
const LANE = 14 // height of a lane of bars
const GAP = 3

const MODIFIERS = new Set(['Shift', 'Alt', 'Control', 'Meta'])
const EDGE_LABEL: Record<DragMode, string> = { move: tr('the whole segment', 'el tramo entero'), begin: tr('the start', 'el inicio'), end: tr('the end', 'el fin') }

const pct = (ms: number, d: number) => `${msToFrac(ms, d) * 100}%`
const spanLabel = (s: Span) => `${formatTime(s.beginMs)} – ${formatTime(s.endMs)}`

type Drag = {
  mode: DragMode | 'draw' | 'click'
  key?: string
  span?: Span
  x: number
  startMs: number
  left: number
  width: number
  moved: boolean
  last?: Span | null
}

export function AvTimeline({
  trackRef,
  durationMs,
  nowMs,
  bars,
  faint,
  activeKey,
  pending,
  coding,
  stopAtMs,
  onKeepPlaying,
  onSeek,
  onPick,
  onAdjust,
  onDraw,
  onNudge,
  onMark,
  onCode,
  onCancel,
}: {
  trackRef: RefObject<HTMLDivElement | null>
  durationMs: number
  nowMs: number
  bars: TimelineBar[]
  /** transcript quotes with a time: they look faint and can only be selected */
  faint: TimelineBar[]
  activeKey?: string
  pending: PendingSpan | null
  /** the code toolbar is open for the pending segment */
  coding: boolean
  /** a quote is playing and will stop at its end (ms) */
  stopAtMs?: number | null
  /** keep going: do not stop at the end of the quote */
  onKeepPlaying?: () => void
  onSeek: (ms: number) => void
  onPick: (key: string) => void
  onAdjust: (key: string, s: Span) => void
  /** new segment drawn (or the pending one, corrected) */
  onDraw: (s: Span, rect: Rect) => void
  /** the new segment was adjusted with the keyboard (without opening the code toolbar) */
  onNudge: (s: Span) => void
  onMark: (which: 'begin' | 'end') => void
  /** code the new segment (kb: with Enter, the toolbar takes the focus) */
  onCode: (kb?: boolean) => void
  onCancel: () => void
}) {
  const drag = useRef<Drag | null>(null)
  const [live, setLive] = useState<{ key: string; span: Span } | null>(null)
  const [width, setWidth] = useState(0)
  // Keyboard: what the arrows move (the whole segment, its start or its end) and the burst in progress.
  const [edgeFor, setEdgeFor] = useState<{ key?: string; edge: DragMode }>({ edge: 'move' })
  const edge = edgeFor.key === activeKey ? edgeFor.edge : 'move'
  const pendingEdge = edgeFor.key === PENDING ? edgeFor.edge : 'move'
  const [focused, setFocused] = useState<'active' | 'pending' | null>(null)
  const [keyed, burst] = useKeyBurst<{ key: string; span: Span }>((k) => onAdjust(k.key, k.span))

  useLayoutEffect(() => {
    const el = trackRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [trackRef])

  const lanes = assignLanes(bars.map((b) => b.span))
  const nLanes = Math.max(1, ...lanes.map((l) => l + 1))
  const barsH = nLanes * LANE + (nLanes - 1) * GAP
  const faintTop = 6 + barsH + 5
  const height = faintTop + (faint.length ? 6 + 6 : 1)
  const done = isComplete(pending) ? pending : null
  const spanOf = (key: string) => (key === PENDING ? (done ?? undefined) : bars.find((b) => b.key === key)?.span)
  const shown = (key: string, s: Span) => (live?.key === key ? live.span : keyed?.key === key ? keyed.span : s)
  const barEl = (key: string) => trackRef.current?.querySelector<HTMLElement>(`.av-bar[data-key="${CSS.escape(key)}"]:not(.faint):not(.pending)`)

  // Once the quote is selected with a click (or from the list, if the focus was left nowhere), the focus moves to its
  // bar so that the arrows adjust it right away.
  useEffect(() => {
    if (!activeKey) return
    const now = document.activeElement
    if (!now || now === document.body) barEl(activeKey)?.focus({ preventScroll: true })
  }, [activeKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // The segment just completed (with I and O, or by dragging) takes the focus, unless someone is typing in a field:
  // that way the arrows adjust it before coding it.
  const hasDone = !!done
  // A new segment starts by moving whole (it does not inherit the edge selected in the previous one).
  const [hadDone, setHadDone] = useState(hasDone)
  if (hadDone !== hasDone) {
    setHadDone(hasDone)
    if (edgeFor.key === PENDING) setEdgeFor({ edge: 'move' })
  }
  useEffect(() => {
    const now = document.activeElement as HTMLElement | null
    if (!hasDone || (now && (now.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(now.tagName)))) return
    trackRef.current?.querySelector<HTMLElement>('.av-bar.pending[data-key]')?.focus({ preventScroll: true })
  }, [hasDone, trackRef])

  const onPendingKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!done) return
    if (e.key === 'Escape') {
      // Esc goes back to moving the whole segment; if it already was, it discards the segment (with the code toolbar
      // open, the first Esc closes the toolbar).
      if (pendingEdge !== 'move') {
        setEdgeFor({ key: PENDING, edge: 'move' })
        e.stopPropagation()
      } else if (!coding) {
        e.stopPropagation()
        onCancel()
      }
      return
    }
    if (MODIFIERS.has(e.key)) return
    const pickEdge = nextEdge(pendingEdge, e.key, e.code)
    if (pickEdge) {
      e.preventDefault()
      setEdgeFor({ key: PENDING, edge: pickEdge })
      return
    }
    const n = spanNudge(e.key, pendingEdge, { shift: e.shiftKey, alt: e.altKey, meta: e.metaKey, ctrl: e.ctrlKey })
    if (n) {
      e.preventDefault()
      // The new segment is not a quote yet: it is adjusted directly, with no undo steps.
      if (!drag.current) onNudge(dragSpan(done, n.mode, n.deltaMs, durationMs))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      onCode(true)
    }
  }
  const onBarKey = (e: KeyboardEvent<HTMLDivElement>, b: TimelineBar) => {
    if (e.key === 'Escape') {
      // Esc discards the burst without saving or, if there is none, goes back to moving the whole segment.
      if (burst.cancel() || edge !== 'move') {
        if (edge !== 'move') setEdgeFor({ edge: 'move' })
        e.stopPropagation()
      }
      return
    }
    if (MODIFIERS.has(e.key)) return
    const pickEdge = nextEdge(edge, e.key, e.code)
    if (pickEdge) {
      e.preventDefault()
      setEdgeFor({ key: b.key, edge: pickEdge })
      return
    }
    const n = spanNudge(e.key, edge, { shift: e.shiftKey, alt: e.altKey, meta: e.metaKey, ctrl: e.ctrlKey })
    if (!n) {
      const pending = burst.current !== null
      burst.flush() // another key (e.g. ⌘Z): what was adjusted is saved first
      // Enter or space: listen to the quote (if there was an unsaved burst, that key only saves it).
      if (!pending && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault()
        onPick(b.key) // play the quote
      }
      return
    }
    e.preventDefault()
    if (drag.current) return
    const prev = burst.current?.key === b.key ? burst.current.span : b.span
    burst.push({ key: b.key, span: dragSpan(prev, n.mode, n.deltaMs, durationMs) })
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const t = e.target as HTMLElement
    const box = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - box.left
    const key = t.closest<HTMLElement>('[data-key]')?.dataset.key
    const edge = t.closest<HTMLElement>('[data-edge]')?.dataset.edge as 'begin' | 'end' | undefined
    burst.flush()
    const span = key ? spanOf(key) : undefined
    const editable = key === PENDING || (!!key && key === activeKey)
    const mode: Drag['mode'] = !key ? 'draw' : span && editable ? (edge ?? 'move') : 'click'
    drag.current = { mode, key, span, x: e.clientX, startMs: pxToMs(x, box.width, durationMs), left: box.left, width: box.width, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (!d.moved && Math.abs(dx) < THRESHOLD) return
    d.moved = true
    // Dragging on a bar that cannot be edited marks a new segment on top (segments can overlap).
    if (d.mode === 'click') d.mode = 'draw'
    if (d.mode === 'draw') {
      d.last = spanFrom(d.startMs, pxToMs(e.clientX - d.left, d.width, durationMs), durationMs)
      setLive(d.last ? { key: 'draw', span: d.last } : null)
    } else if (d.span && d.key) {
      d.last = dragSpan(d.span, d.mode, (dx / d.width) * durationMs, durationMs)
      setLive({ key: d.key, span: d.last })
    }
  }
  const finish = (e: PointerEvent<HTMLDivElement>, commit: boolean) => {
    const d = drag.current
    drag.current = null
    const el = e.currentTarget
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
    setLive(null)
    if (!d || !commit) return
    // After a click on a bar, the focus stays on it (to go on with the keyboard).
    if (d.key && d.key !== PENDING && d.mode !== 'draw') barEl(d.key)?.focus({ preventScroll: true })
    if (!d.moved) {
      if (d.mode === 'draw') onSeek(d.startMs)
      else if (d.key && d.key !== PENDING && (d.mode === 'begin' || d.mode === 'end')) setEdgeFor({ key: d.key, edge: d.mode }) // click on an edge: the arrows move it
      else if (d.key && d.key !== PENDING) onPick(d.key)
      return
    }
    if (!d.last) return
    if (d.mode === 'draw' || d.key === PENDING) onDraw(d.last, spanRect(el, d.last, durationMs))
    else if (d.key) onAdjust(d.key, d.last)
  }

  const step = ticks(durationMs, width)
  const active = activeKey ? bars.find((b) => b.key === activeKey) : undefined
  const drawing = live?.key === 'draw' ? live.span : null
  const pendingShown = drawing ?? (done ? shown(PENDING, done) : null)
  const half = pending && !done ? (pending.beginMs ?? pending.endMs)! : undefined

  return (
    <div className="av-timeline">
      <div
        ref={trackRef}
        className={`av-track${live ? ' dragging' : ''}`}
        style={{ height }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => finish(e, true)}
        onPointerCancel={(e) => finish(e, false)}
        title={tr('Drag to mark a segment; click to jump to that time', 'Arrastra para marcar un tramo; clic para saltar a ese tiempo')}
      >
        {step.map((t) => (
          <span key={t} className="av-tick" style={{ left: pct(t, durationMs) }} />
        ))}
        {bars.map((b, i) => {
          const s = shown(b.key, b.span)
          const on = b.key === activeKey
          return (
            <div
              key={b.key}
              data-key={b.key}
              className={`av-bar${on ? ' active' : ''}`}
              title={on ? `${b.title}\n${KEYS_HINT}` : b.title}
              style={{ left: pct(s.beginMs, durationMs), width: pct(s.endMs - s.beginMs, durationMs), top: 6 + lanes[i] * (LANE + GAP), height: LANE, ['--c' as string]: b.color }}
              tabIndex={on ? 0 : -1}
              role={on ? 'group' : undefined}
              aria-roledescription={on ? tr('editable segment', 'tramo editable') : undefined}
              aria-label={on ? `${b.title}. ${KEYS_HINT}` : b.title}
              aria-keyshortcuts={on ? 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Alt+ArrowLeft Alt+ArrowRight [ ] Enter' : undefined}
              onKeyDown={on ? (e) => onBarKey(e, b) : undefined}
              onFocus={on ? () => setFocused('active') : undefined}
              onBlur={
                on
                  ? () => {
                      burst.flush()
                      setFocused(null)
                    }
                  : undefined
              }
            >
              {on && <Handles kb={edge} />}
              {(live?.key === b.key || keyed?.key === b.key) && <span className="av-tag">{spanLabel(s)}</span>}
            </div>
          )
        })}
        {faint.map((b) => (
          <div
            key={b.key}
            data-key={b.key}
            className={`av-bar faint${b.key === activeKey ? ' active' : ''}`}
            title={b.title}
            style={{ left: pct(b.span.beginMs, durationMs), width: pct(b.span.endMs - b.span.beginMs, durationMs), top: faintTop, height: 6, ['--c' as string]: b.color }}
          />
        ))}
        {pendingShown && (
          <div
            data-key={drawing ? undefined : PENDING}
            className="av-bar pending"
            style={{ left: pct(pendingShown.beginMs, durationMs), width: pct(pendingShown.endMs - pendingShown.beginMs, durationMs), top: 2, height: height - 4 }}
            tabIndex={drawing ? undefined : 0}
            role={drawing ? undefined : 'group'}
            aria-roledescription={drawing ? undefined : tr('new segment', 'tramo nuevo')}
            aria-label={drawing ? undefined : tr(`New segment ${spanLabel(pendingShown)}, not saved. ${PENDING_KEYS_HINT}`, `Tramo nuevo ${spanLabel(pendingShown)}, sin guardar. ${PENDING_KEYS_HINT}`)}
            aria-keyshortcuts={drawing ? undefined : 'ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Alt+ArrowLeft Alt+ArrowRight [ ] Enter Escape'}
            onKeyDown={drawing ? undefined : onPendingKey}
            onFocus={drawing ? undefined : () => setFocused('pending')}
            onBlur={drawing ? undefined : () => setFocused(null)}
          >
            {!drawing && <Handles kb={pendingEdge} />}
            <span className="av-tag">{spanLabel(pendingShown)}</span>
          </div>
        )}
        {half !== undefined && !drawing && (
          <div className="av-mark" style={{ left: pct(half, durationMs) }}>
            <span className="av-tag">
              {pending?.beginMs !== undefined ? tr('Start', 'Inicio') : tr('End', 'Fin')} {formatTime(half)}
            </span>
          </div>
        )}
        <div className="av-playhead" style={{ left: pct(nowMs, durationMs) }} />
      </div>
      <div className="av-axis" aria-hidden>
        {step.map((t, i) => (
          <span key={t} style={{ left: pct(t, durationMs) }} className={i === 0 ? 'first' : undefined}>
            {formatTime(t)}
          </span>
        ))}
      </div>

      <div className="av-controls">
        <button className="ghost small" onClick={() => onMark('begin')} title={tr('Mark the start of a segment at the current time (I key)', 'Marcar el inicio de un tramo en el tiempo actual (tecla I)')}>
          <ArrowRightFromLine size={14} /> {tr('Mark start', 'Marcar inicio')} <kbd>I</kbd>
        </button>
        <button className="ghost small" onClick={() => onMark('end')} title={tr('Mark the end of the segment at the current time (O key)', 'Marcar el fin del tramo en el tiempo actual (tecla O)')}>
          <ArrowRightToLine size={14} /> {tr('Mark end', 'Marcar fin')} <kbd>O</kbd>
        </button>
        {pending ? (
          <span className="av-status">
            {done ? (
              <>
                {tr('New segment', 'Tramo nuevo')} <strong>{spanLabel(done)}</strong>
                {!coding && (
                  <button className="primary small" onClick={() => onCode()} title={tr('Choose or create a code for this segment', 'Elegir o crear un código para este tramo')}>
                    <Tag size={13} /> {tr('Code…', 'Codificar…')}
                  </button>
                )}
              </>
            ) : (
              <span className="muted">
                {pending.beginMs !== undefined ? tr(`Starts at ${formatTime(pending.beginMs)}: mark the end`, `Inicio en ${formatTime(pending.beginMs)}: marca el fin`) : tr(`Ends at ${formatTime(pending.endMs ?? 0)}: mark the start`, `Fin en ${formatTime(pending.endMs ?? 0)}: marca el inicio`)}
              </span>
            )}
            <button className="icon-btn small" onClick={onCancel} title={tr('Discard the segment (Esc)', 'Descartar el tramo (Esc)')}>
              <X size={14} />
            </button>
          </span>
        ) : active ? (
          <span className="av-status">
            <span className="muted">{tr('Selected segment', 'Tramo elegido')}</span> <strong>{spanLabel(shown(active.key, active.span))}</strong>
            <AdjustToNow span={active.span} nowMs={nowMs} durationMs={durationMs} onAdjust={(s) => onAdjust(active.key, s)} />
          </span>
        ) : (
          bars.length === 0 && <span className="muted small av-status">{tr('Drag on the timeline, or mark start and end while you listen, to quote a segment.', 'Arrastra sobre la línea de tiempo, o marca inicio y fin mientras escuchas, para citar un tramo.')}</span>
        )}
        {typeof stopAtMs === 'number' && (
          <span className="av-stop" role="status">
            <CircleStop size={13} /> {tr('Stops at the end of the quote (', 'Se detiene al final de la cita (')}{formatTime(stopAtMs)})
            {onKeepPlaying && (
              <button className="ghost small" onClick={onKeepPlaying} title={tr('Keep playing after the end of the quote', 'Seguir reproduciendo después del final de la cita')}>
                {tr('Keep playing', 'Seguir de largo')}
              </button>
            )}
          </span>
        )}
      </div>
      {/* It keeps its place without the focus: if the text below moved on mouse down, the selection would be lost. */}
      {done && (
        <p className={`av-keys muted small${focused === 'pending' ? '' : ' idle'}`} aria-hidden>
          <kbd>←</kbd>
          <kbd>→</kbd> {tr('move', 'mueven')} {EDGE_LABEL[pendingEdge]} · <kbd>⇧</kbd> {tr('by 1 s', 'de a 1 s')} · <kbd>[</kbd>
          <kbd>]</kbd> {tr('start or end', 'inicio o fin')} · <kbd>⌥</kbd> {tr('+ arrows: the end', '+ flechas: el fin')} · <kbd>Enter</kbd>{' '}
          {tr('code', 'codificar')} · <kbd>Esc</kbd> {pendingEdge !== 'move' ? tr('whole segment', 'tramo entero') : tr('discard', 'descartar')}
        </p>
      )}
      {active && !pending && (
        <p className={`av-keys muted small${focused === 'active' ? '' : ' idle'}`} aria-hidden>
          <kbd>←</kbd>
          <kbd>→</kbd> {tr('move', 'mueven')} {EDGE_LABEL[edge]} · <kbd>⇧</kbd> {tr('by 1 s', 'de a 1 s')} · <kbd>[</kbd>
          <kbd>]</kbd> {tr('start or end', 'inicio o fin')}
          {edge !== 'move' && (
            <>
              {' '}
              · <kbd>Esc</kbd> {tr('whole segment', 'tramo entero')}
            </>
          )}{' '}
          · <kbd>⌥</kbd> {tr('+ arrows: the end', '+ flechas: el fin')} · <kbd>Enter</kbd> {tr('listen', 'escuchar')}
        </p>
      )}
    </div>
  )
}

const KEYS_HINT = tr('Arrows: move (Shift: by 1 s) · [ and ]: select start or end · Option/Alt + arrows: move the end · Enter: listen', 'Flechas: mover (Mayús: de a 1 s) · [ y ]: elegir inicio o fin · Opción/Alt + flechas: mover el fin · Enter: escuchar')
const PENDING_KEYS_HINT = tr('Arrows: move (Shift: by 1 s) · [ and ]: select start or end · Option/Alt + arrows: move the end · Enter: code · Esc: discard', 'Flechas: mover (Mayús: de a 1 s) · [ y ]: elegir inicio o fin · Opción/Alt + flechas: mover el fin · Enter: codificar · Esc: descartar')

/** Handles on the edges; `kb` marks the edge that the arrows move. */
function Handles({ kb }: { kb: DragMode }) {
  return (
    <>
      <span className={`av-handle begin${kb === 'begin' ? ' kb' : ''}`} data-edge="begin" title={tr('Drag to move the start (click: move it with the arrows)', 'Arrastra para mover el inicio (clic: moverlo con las flechas)')} />
      <span className={`av-handle end${kb === 'end' ? ' kb' : ''}`} data-edge="end" title={tr('Drag to move the end (click: move it with the arrows)', 'Arrastra para mover el fin (clic: moverlo con las flechas)')} />
    </>
  )
}

/** “Start here” / “End here”: takes an edge of the selected segment to the current playback time. */
function AdjustToNow({ span, nowMs, durationMs, onAdjust }: { span: Span; nowMs: number; durationMs: number; onAdjust: (s: Span) => void }) {
  const now = Math.round(Math.min(nowMs, durationMs))
  const canBegin = now !== span.beginMs && span.endMs - now >= MIN_SPAN_MS
  const canEnd = now !== span.endMs && now - span.beginMs >= MIN_SPAN_MS
  return (
    <>
      <button className="ghost small" disabled={!canBegin} onClick={() => onAdjust({ beginMs: now, endMs: span.endMs })} title={tr(`Move the start of the selected segment to the current time (${formatTime(now)})`, `Mover el inicio del tramo elegido al tiempo actual (${formatTime(now)})`)}>
        <ArrowRightFromLine size={14} /> {tr('Start here', 'Inicio aquí')}
      </button>
      <button className="ghost small" disabled={!canEnd} onClick={() => onAdjust({ beginMs: span.beginMs, endMs: now })} title={tr(`Move the end of the selected segment to the current time (${formatTime(now)})`, `Mover el fin del tramo elegido al tiempo actual (${formatTime(now)})`)}>
        <ArrowRightToLine size={14} /> {tr('End here', 'Fin aquí')}
      </button>
    </>
  )
}
