// Text of a document with its quotes highlighted, and reading of what the user selects.

import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../../i18n.ts'
import { segments } from '../helpers.ts'
import { layoutMargin, type PlacedBox } from './margin.ts'

export interface Range {
  id: string
  start: number
  end: number
  color: string
  /** the quote's codes, for the margin */
  labels?: MarginLabel[]
}

export interface MarginLabel {
  name: string
  color: string
}

/** Text with the quotes highlighted. Overlaps are marked with a thicker underline. */
export function HighlightedText({
  text,
  ranges,
  activeId,
  onPick,
  prefix,
  onSelectText,
  margin = false,
  playing,
  onTextClick,
  activeCard,
  reveal,
}: {
  text: string
  ranges: Range[]
  activeId?: string
  onPick: (id: string) => void
  prefix: string
  /** if given, the user can select text to create quotes */
  onSelectText?: (sel: TextPick | null) => void
  /** shows the code margin next to the text */
  margin?: boolean
  /** segment being played (transcripts): it stands out and is kept in view */
  playing?: { start: number; end: number }
  /** click on the text (outside a quote), with the position where that segment starts */
  onTextClick?: (position: number) => void
  /** with the margin: the active quote's card, which goes in the margin level with its text (like a comment) */
  activeCard?: ReactNode
  /** passage to bring into view and leave selected (a result of the search) */
  reveal?: { start: number; end: number }
}) {
  const root = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(ranges.map((r) => [r.id, r])), [ranges])
  const segs = useMemo(
    () =>
      segments(text.length, playing ? [...ranges, { id: NOW, ...playing }] : ranges).map((x) => ({
        ...x,
        ids: x.ids.filter((id) => id !== NOW),
        now: x.ids.includes(NOW),
      })),
    [text, ranges, playing],
  )
  const active = activeId ? byId.get(activeId) : undefined
  const [hover, setHover] = useState<MarginGroup | null>(null)
  /** tray below the text where the quote card goes when the margin is too narrow for it */
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null)

  // Follow the playback: the segment being played is kept in view (without fighting whoever is selecting).
  useEffect(() => {
    if (!playing || window.getSelection()?.isCollapsed === false) return
    document.getElementById(`seg-${prefix}-${playing.start}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [playing?.start, prefix]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active) return
    document.getElementById(`seg-${prefix}-${active.start}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [active, prefix])

  useEffect(() => {
    if (!reveal || !root.current) return
    const a = domPoint(root.current, reveal.start)
    const b = domPoint(root.current, reveal.end)
    if (!a || !b) return
    window.getSelection()?.setBaseAndExtent(a.node, a.offset, b.node, b.offset)
    const box = scrollParent(root.current)
    const at = window.getSelection()?.getRangeAt(0).getBoundingClientRect()
    if (box && at) box.scrollTop += at.top - box.getBoundingClientRect().top - box.clientHeight / 3
  }, [reveal])

  const onMouseUp = () => {
    if (!onSelectText || !root.current) return
    // Wait for the browser to finish updating the selection (double click, etc.).
    window.setTimeout(() => onSelectText(readSelection(root.current!, text)), 0)
  }

  const textEl = (
    <div className={`doc-text${onSelectText ? ' selectable' : ''}`} ref={root} onMouseUp={onMouseUp}>
      {segs.map((s) => {
        if (!s.ids.length) {
          return (
            <span
              key={s.start}
              id={`seg-${prefix}-${s.start}`}
              data-start={s.start}
              data-end={s.end}
              className={`${s.now ? 'now' : ''}${onTextClick ? ' seekable' : ''}` || undefined}
              onClick={
                onTextClick
                  ? () => {
                      if (window.getSelection()?.isCollapsed === false) return
                      onTextClick(s.start)
                    }
                  : undefined
              }
            >
              {text.slice(s.start, s.end)}
            </span>
          )
        }
        // The shortest quote (the innermost) sets the color.
        const inner = s.ids.map((id) => byId.get(id)!).sort((a, b) => a.end - a.start - (b.end - b.start))[0]
        const isActive = activeId !== undefined && s.ids.includes(activeId)
        return (
          <span
            key={s.start}
            id={`seg-${prefix}-${s.start}`}
            data-start={s.start}
            data-end={s.end}
            className={`hl${isActive ? ' active' : ''}${s.now ? ' now' : ''}${s.ids.length > 1 ? ' overlap' : ''}${hover && s.ids.some((id) => hover.ids.includes(id)) ? ' hovered' : ''}`}
            style={{ ['--c' as string]: isActive ? active!.color : inner.color }}
            onClick={() => {
              // If the user is selecting text, it is not a click to choose a quote.
              if (window.getSelection()?.isCollapsed === false) return
              onPick(isActive && s.ids.length > 1 ? s.ids[(s.ids.indexOf(activeId!) + 1) % s.ids.length] : inner.id)
            }}
            title={tr(s.ids.length === 1 ? '1 quote' : `${s.ids.length} quotes`, `${s.ids.length} cita(s)`)}
          >
            {text.slice(s.start, s.end)}
          </span>
        )
      })}
    </div>
  )
  if (!margin) return textEl
  return (
    <>
      <div className="doc-flow">
        {textEl}
        <CodeMargin textRef={root} ranges={ranges} text={text} activeId={activeId} onPick={onPick} onHover={setHover} activeCard={activeCard} sheet={sheet} />
      </div>
      <div className="quote-sheet" ref={setSheet} />
    </>
  )
}

/** Quotes with the same stretch of text: a single bar in the margin. */
interface MarginGroup {
  key: string
  ids: string[]
  start: number
  end: number
  color: string
  labels: MarginLabel[]
}

/** id of the segment being played, so that it splits the text just like a quote */
const NOW = '\u0000ahora'

const LANE = 7
/** height of each line of the label (one code per line) */
const LINE_H = 20
/** minimum margin width for the quote card to fit in it */
const CARD_MIN_W = 200
/** space between the quote card and the next label */
const CARD_GAP = 8
/** the card rises a little above its quote (document.css: .m-card, margin-top) */
const CARD_LIFT = 6
/** space between the centered quote and the card in the bottom tray (on top of the card's height) */
const SHEET_AIR = 28

/** The container that scrolls (in the app, the main panel). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o === 'auto' || o === 'scroll') return p
  }
  return null
}

/**
 * Code margin: one bar per quote, aligned with its text, and next to it the codes it has. It measures the real
 * position of each quote on screen, so it is recalculated if the width changes or the fonts load.
 */
function CodeMargin({
  textRef,
  ranges,
  text,
  activeId,
  onPick,
  onHover,
  activeCard,
  sheet,
}: {
  textRef: RefObject<HTMLDivElement | null>
  ranges: Range[]
  text: string
  activeId?: string
  onPick: (id: string) => void
  onHover: (g: MarginGroup | null) => void
  activeCard?: ReactNode
  /**
   * where the card goes if the margin is too narrow (it sticks to the bottom, without covering the quote: see
   * scrollPadding)
   */
  sheet: HTMLDivElement | null
}) {
  const groups = useMemo(() => {
    const map = new Map<string, MarginGroup>()
    for (const r of ranges) {
      if (r.end <= r.start) continue
      const key = `${r.start}-${r.end}`
      const g = map.get(key)
      if (!g) {
        map.set(key, { key, ids: [r.id], start: r.start, end: r.end, color: r.color, labels: [...(r.labels ?? [])] })
        continue
      }
      g.ids.push(r.id)
      for (const l of r.labels ?? []) if (!g.labels.some((x) => x.name === l.name)) g.labels.push(l)
    }
    return [...map.values()]
  }, [ranges])
  const [layout, setLayout] = useState<{ placed: PlacedBox[]; lanes: number; height: number; narrow: boolean }>({ placed: [], lanes: 0, height: 0, narrow: false })
  const marginRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  /** height of the active quote's card: the labels further down shift so they do not end up under it */
  const [cardH, setCardH] = useState(0)
  const activeKey = activeCard && activeId !== undefined ? groups.find((g) => g.ids.includes(activeId))?.key : undefined

  const measure = useCallback(() => {
    const el = textRef.current
    if (!el) return
    const base = el.getBoundingClientRect().top
    // Narrow (only the bars fit): the card does not fit in the margin and goes in the bottom tray.
    const narrow = (marginRef.current?.offsetWidth ?? 0) < CARD_MIN_W
    const boxes = []
    for (const g of groups) {
      const a = el.querySelector<HTMLElement>(`[data-start="${g.start}"]`)
      const b = el.querySelector<HTMLElement>(`[data-end="${g.end}"]`)
      if (!a || !b) continue
      const ra = a.getClientRects()
      const rb = b.getClientRects()
      const top = (ra[0] ?? a.getBoundingClientRect()).top - base
      const bottom = (rb[rb.length - 1] ?? b.getBoundingClientRect()).bottom - base
      // The card reserves only the space it visibly takes (it rises by CARD_LIFT): before, the labels just below
      // shifted even if it did not touch them.
      const labelHeight = g.key === activeKey && !narrow && cardH ? cardH - CARD_LIFT + CARD_GAP : Math.max(1, g.labels.length) * LINE_H + 4
      boxes.push({ key: g.key, top, bottom: Math.max(bottom, top + 4), labelHeight })
    }
    const { placed, lanes } = layoutMargin(boxes, LINE_H + 4)
    const last = placed.reduce((m, b) => Math.max(m, b.labelTop + (b.labelHeight ?? 0)), 0)
    setLayout({ placed, lanes, height: Math.max(el.offsetHeight, last), narrow })
  }, [groups, textRef, activeKey, cardH])

  // The card changes height when edited (comment, codes, links): it is measured again. In the bottom tray, the area
  // that scrolls the page reserves that height (scroll-padding): when a quote is chosen, it is centered in what is
  // visible above the card, never under it.
  useLayoutEffect(() => {
    const card = cardRef.current
    if (!card) {
      setCardH(0)
      return
    }
    const scroller = layout.narrow ? scrollParent(card) : null
    const update = () => {
      setCardH(card.offsetHeight)
      if (scroller) scroller.style.scrollPaddingBottom = `${card.offsetHeight + SHEET_AIR}px`
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(card)
    return () => {
      ro.disconnect()
      if (scroller) scroller.style.scrollPaddingBottom = ''
    }
  }, [activeKey, layout.narrow, sheet])

  useLayoutEffect(measure, [measure, text])
  useEffect(() => {
    const el = textRef.current
    if (!el) return
    let frame = 0
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const ro = new ResizeObserver(later)
    ro.observe(el)
    void document.fonts?.ready.then(later)
    return () => {
      ro.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [measure, textRef])

  const byKey = useMemo(() => new Map(groups.map((g) => [g.key, g])), [groups])
  const labelLeft = layout.lanes * LANE + 8
  const floating = activeKey && layout.narrow
  return (
    <div className="code-margin" ref={marginRef} style={{ height: layout.height }} onMouseLeave={() => onHover(null)}>
      {floating &&
        sheet &&
        createPortal(
          <div className="m-sheet" ref={cardRef} role="group" aria-label={tr('Selected quote', 'Cita elegida')}>
            <ol className="quote-list">{activeCard}</ol>
          </div>,
          sheet,
        )}
      {layout.placed.map((b) => {
        const g = byKey.get(b.key)
        if (!g) return null
        const isActive = activeId !== undefined && g.ids.includes(activeId)
        const card =
          b.key === activeKey && !layout.narrow ? (
            <div className="m-card" ref={cardRef} style={{ top: b.labelTop, left: labelLeft }} role="group" aria-label={tr('Selected quote', 'Cita elegida')}>
              <ol className="quote-list">{activeCard}</ol>
            </div>
          ) : null
        const pickIt = () => onPick(isActive && g.ids.length > 1 ? g.ids[(g.ids.indexOf(activeId!) + 1) % g.ids.length] : g.ids[0])
        const names = g.labels.map((l) => l.name).join(', ') || tr('Quote with no code', 'Cita sin código')
        const enter = () => onHover(g)
        return (
          <Fragment key={b.key}>
            <button
              className={`m-bar${isActive ? ' active' : ''}`}
              style={{ top: b.top, height: b.bottom - b.top, left: b.lane * LANE, ['--c' as string]: g.color }}
              title={names}
              aria-label={names}
              onClick={pickIt}
              onMouseEnter={enter}
            />
            {card ?? (
            <button
              className={`m-label${isActive ? ' active' : ''}`}
              style={{ top: b.labelTop, left: labelLeft }}
              title={names}
              onClick={pickIt}
              onMouseEnter={enter}
            >
              {g.labels.length ? (
                g.labels.map((l) => (
                  <span key={l.name} className="m-code" style={{ ['--c' as string]: l.color }}>
                    <span>{l.name}</span>
                  </span>
                ))
              ) : (
                <span className="m-code free">
                  <span>{tr('No code', 'Sin código')}</span>
                </span>
              )}
            </button>
            )}
          </Fragment>
        )
      })}
    </div>
  )
}

export interface TextPick {
  start: number
  end: number
  /** position of the selection on screen, to place the toolbar */
  rect: { top: number; left: number; bottom: number; right: number }
}

/** The DOM point (text node + offset) of a position in the text: the opposite of pointOffset. */
function domPoint(root: HTMLElement, pos: number): { node: Node; offset: number } | undefined {
  for (const span of root.querySelectorAll<HTMLElement>('[data-start]')) {
    const start = Number(span.dataset.start)
    if (pos >= start && pos <= Number(span.dataset.end) && span.firstChild) return { node: span.firstChild, offset: pos - start }
  }
  return undefined
}

/** Converts a DOM point (node + offset) into a position in the text, using data-start/data-end. */
function pointOffset(root: HTMLElement, node: Node, offset: number): number | undefined {
  if (node.nodeType === Node.TEXT_NODE) {
    const span = node.parentElement?.closest<HTMLElement>('[data-start]')
    return span && root.contains(span) ? Number(span.dataset.start) + offset : undefined
  }
  const el = node as HTMLElement
  if (el === root) {
    const child = root.children[offset] as HTMLElement | undefined
    if (child?.dataset.start) return Number(child.dataset.start)
    const last = root.lastElementChild as HTMLElement | null
    return last?.dataset.end ? Number(last.dataset.end) : undefined
  }
  const span = el.closest?.<HTMLElement>('[data-start]')
  if (!span || !root.contains(span)) return undefined
  return offset === 0 ? Number(span.dataset.start) : Number(span.dataset.end)
}

/** Reads the browser selection as a range [start, end) of the text, without spaces at the edges. */
function readSelection(root: HTMLElement, text: string): TextPick | null {
  const sel = window.getSelection()
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null
  const r = sel.getRangeAt(0)
  if (!r.intersectsNode(root)) return null
  let start = root.contains(r.startContainer) ? pointOffset(root, r.startContainer, r.startOffset) : 0
  let end = root.contains(r.endContainer) ? pointOffset(root, r.endContainer, r.endOffset) : text.length
  if (start === undefined || end === undefined) return null
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  if (end <= start) return null
  const b = r.getBoundingClientRect()
  return { start, end, rect: { top: b.top, left: b.left, bottom: b.bottom, right: b.right } }
}
