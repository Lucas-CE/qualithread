// Text of a document with its quotes highlighted, and reading of what the user selects.

import { useEffect, useMemo, useRef } from 'react'
import { tr } from '../../i18n.ts'
import { segments } from '../helpers.ts'

export interface Range {
  id: string
  start: number
  end: number
  color: string
}

/** ids that split the text just like a quote: the segment being played, the passage being marked and the one searched for */
const NOW = '\u0000now'
const PICKED = '\u0000picked'
const FOUND = '\u0000found'

/** Lines of the text with their position; `n` counts the ones with something written, like the citations do. */
function linesOf(text: string): { start: number; end: number; n?: number }[] {
  const out: { start: number; end: number; n?: number }[] = []
  let n = 0
  for (let at = 0; at <= text.length; ) {
    const nl = text.indexOf('\n', at)
    const next = nl === -1 ? text.length : nl
    const end = text[next - 1] === '\r' && next > at ? next - 1 : next
    out.push({ start: at, end, n: text.slice(at, end).trim() ? ++n : undefined })
    at = next + 1
  }
  return out
}

/** Text with the quotes highlighted. Overlaps are marked with a thicker underline. */
export function HighlightedText({
  text,
  ranges,
  activeId,
  onPick,
  onSelectText,
  numbered = false,
  isQuestion,
  picked,
  playing,
  onTextClick,
  reveal,
}: {
  text: string
  ranges: Range[]
  activeId?: string
  onPick: (id: string) => void
  /** if given, the user can select text to create quotes */
  onSelectText?: (sel: TextPick | null) => void
  /** paragraphs apart from each other, with their number at the side (the one used to cite them) */
  numbered?: boolean
  /** lines of the interviewer, in a quieter color */
  isQuestion?: (line: string) => boolean
  /** passage that is being marked right now */
  picked?: { start: number; end: number }
  /** segment being played (transcripts): it stands out and is kept in view */
  playing?: { start: number; end: number }
  /** click on the text (outside a quote), with the position where that segment starts */
  onTextClick?: (position: number) => void
  /** passage to bring into view and point out (a result of the search) */
  reveal?: { start: number; end: number }
}) {
  const root = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(ranges.map((r) => [r.id, r])), [ranges])
  const lines = useMemo(() => linesOf(text), [text])
  const segs = useMemo(
    () =>
      segments(text.length, [...ranges, ...(playing ? [{ id: NOW, ...playing }] : []), ...(picked ? [{ id: PICKED, ...picked }] : []), ...(reveal ? [{ id: FOUND, ...reveal }] : [])]).map((x) => ({
        ...x,
        ids: x.ids.filter((id) => byId.has(id)),
        now: x.ids.includes(NOW),
        picked: x.ids.includes(PICKED),
        found: x.ids.includes(FOUND),
      })),
    [text, ranges, byId, playing, picked, reveal],
  )
  const active = activeId ? byId.get(activeId) : undefined

  // Follow the playback: the segment being played is kept in view (without fighting whoever is selecting).
  useEffect(() => {
    if (!playing || !root.current || window.getSelection()?.isCollapsed === false) return
    spanFrom(root.current, playing.start)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [playing?.start]) // eslint-disable-line react-hooks/exhaustive-deps

  // The chosen quote is brought into view only if it cannot be seen.
  useEffect(() => {
    const el = active && root.current && spanFrom(root.current, active.start)
    const box = root.current && scrollParent(root.current)
    if (!el || !box) return
    const at = el.getBoundingClientRect()
    const view = box.getBoundingClientRect()
    if (sheetOver(root.current!)) return
    if (at.top < view.top + 8 || at.top > view.top + box.clientHeight * 0.8) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [activeId, active?.start]) // eslint-disable-line react-hooks/exhaustive-deps

  // On a phone the panel of the phrase comes up from the bottom: the phrase is left above it.
  const shown = picked ?? active
  useEffect(() => {
    const sheet = root.current && sheetOver(root.current)
    const box = root.current && scrollParent(root.current)
    if (!shown || !sheet || !box) return
    const at = spanRange(root.current!, shown)?.getBoundingClientRect()
    if (!at) return
    const top = box.getBoundingClientRect().top + 12
    const bottom = sheet.getBoundingClientRect().top - 12
    if (at.top >= top && at.bottom <= bottom) return
    box.scrollBy({ top: at.top - Math.max(top, bottom - at.height), behavior: 'smooth' })
  }, [shown?.start, shown?.end]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!reveal || !root.current) return
    const box = scrollParent(root.current)
    const at = spanRange(root.current, reveal)?.getBoundingClientRect()
    if (box && at) box.scrollTop += at.top - box.getBoundingClientRect().top - box.clientHeight / 3
  }, [reveal])

  const read = useRef(() => {})
  useEffect(() => {
    read.current = () => root.current && onSelectText?.(readSelection(root.current, text))
  })
  // With a finger there is no “mouse up” when the handles of the selection are moved: it waits for them to stop.
  useEffect(() => {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return
    let timer = 0
    const onChange = () => {
      window.clearTimeout(timer)
      const sel = window.getSelection()
      if (sel && !sel.isCollapsed && root.current && sel.anchorNode && root.current.contains(sel.anchorNode)) timer = window.setTimeout(() => read.current(), 700)
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('selectionchange', onChange)
    }
  }, [])

  const piece = (s: (typeof segs)[number], start: number, end: number) => {
    const at = { 'data-start': start, 'data-end': end }
    const extra = `${s.now ? ' now' : ''}${s.picked ? ' picked' : ''}${s.found ? ' found' : ''}`
    if (!s.ids.length) {
      return (
        <span
          key={start}
          {...at}
          className={`${extra}${onTextClick ? ' seekable' : ''}`.trim() || undefined}
          onClick={
            onTextClick
              ? () => {
                  if (window.getSelection()?.isCollapsed === false) return
                  onTextClick(s.start)
                }
              : undefined
          }
        >
          {text.slice(start, end)}
        </span>
      )
    }
    // The shortest quote (the innermost) sets the color.
    const inner = s.ids.map((id) => byId.get(id)!).sort((a, b) => a.end - a.start - (b.end - b.start))[0]
    const isActive = activeId !== undefined && s.ids.includes(activeId)
    return (
      <span
        key={start}
        {...at}
        className={`hl${isActive ? ' active' : ''}${s.ids.length > 1 ? ' overlap' : ''}${extra}`}
        style={{ ['--c' as string]: isActive ? active!.color : inner.color }}
        onClick={() => {
          // If the user is selecting text, it is not a click to choose a quote.
          if (window.getSelection()?.isCollapsed === false) return
          onPick(isActive && s.ids.length > 1 ? s.ids[(s.ids.indexOf(activeId!) + 1) % s.ids.length] : inner.id)
        }}
        title={s.ids.length > 1 ? tr(`${s.ids.length} phrases here: click again for the next one`, `${s.ids.length} frases aquí: toca de nuevo para la siguiente`) : undefined}
      >
        {text.slice(start, end)}
      </span>
    )
  }

  /** With the keyboard: ↑↓ choose a paragraph, Shift + ← → trim it (the browser does it) and Enter marks it. */
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const r = root.current
    const sel = window.getSelection()
    if (!r || !sel || e.target !== r || e.ctrlKey || e.metaKey || e.altKey) return
    const own = !!sel.anchorNode && r.contains(sel.anchorNode) && !sel.isCollapsed
    if (e.key === 'Enter' && own) {
      e.preventDefault()
      read.current()
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey) {
      e.preventDefault()
      const all = [...r.querySelectorAll<HTMLElement>('.para:not(.blank)')]
      const top = (scrollParent(r)?.getBoundingClientRect().top ?? 0) + 8
      const now = own ? all.findIndex((x) => x.contains(sel.anchorNode)) : -1
      const to = now < 0 ? all.findIndex((x) => x.getBoundingClientRect().bottom > top) : now + (e.key === 'ArrowDown' ? 1 : -1)
      const next = all[Math.max(0, Math.min(to, all.length - 1))]
      const first = next?.querySelector('[data-start]')?.firstChild
      const last = [...(next?.querySelectorAll('[data-start]') ?? [])].at(-1)?.firstChild
      if (!first || !last) return
      sel.setBaseAndExtent(first, 0, last, last.textContent?.length ?? 0)
      next.scrollIntoView({ block: 'nearest' })
    }
  }

  let k = 0
  return (
    <div
      {...(onSelectText
        ? {
            tabIndex: 0,
            role: 'group',
            'aria-label': tr('Text. Up and down arrows: choose a paragraph. Shift and left or right: trim it. Enter: mark it.', 'Texto. Flechas arriba y abajo: elegir un párrafo. Mayúscula con izquierda o derecha: recortarlo. Enter: marcarlo.'),
            onKeyDown,
          }
        : {})}
      className={`doc-text${onSelectText ? ' selectable' : ''}${numbered ? ' numbered' : ''}`}
      ref={root}
      // Wait for the browser to finish updating the selection (double click, etc.).
      onMouseUp={onSelectText ? () => void window.setTimeout(() => read.current(), 0) : undefined}
    >
      {lines.map((l) => {
        if (l.n === undefined) return numbered ? null : <div key={l.start} className="para blank" />
        while (k < segs.length && segs[k].end <= l.start) k++
        const inside = []
        for (let i = k; i < segs.length && segs[i].start < l.end; i++) inside.push(piece(segs[i], Math.max(segs[i].start, l.start), Math.min(segs[i].end, l.end)))
        return (
          <div key={l.start} className={`para${isQuestion?.(text.slice(l.start, l.end)) ? ' asks' : ''}`} data-p={numbered ? l.n : undefined}>
            {inside}
          </div>
        )
      })}
    </div>
  )
}

/** The container that scrolls (in the app, the middle column; in small windows, the whole page). */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

/** The panel of the phrase, when it covers the bottom of the text instead of being at its side. */
function sheetOver(root: HTMLElement): HTMLElement | undefined {
  const panel = root.closest('.study')?.querySelector<HTMLElement>('.study-right')
  return panel && getComputedStyle(panel).position === 'sticky' ? panel : undefined
}

const spansOf = (root: HTMLElement) => root.querySelectorAll<HTMLElement>('[data-start]')
/** The first piece of text at that position or after it. */
function spanFrom(root: HTMLElement, pos: number): HTMLElement | undefined {
  for (const span of spansOf(root)) if (Number(span.dataset.end) > pos) return span
  return undefined
}
/** Browser range of a passage, to know where it is on the screen. */
function spanRange(root: HTMLElement, at: { start: number; end: number }): globalThis.Range | undefined {
  const a = spanFrom(root, at.start)
  if (!a?.firstChild) return undefined
  const r = document.createRange()
  r.setStart(a.firstChild, Math.max(0, at.start - Number(a.dataset.start)))
  r.setEnd(a.firstChild, Math.min(a.textContent.length, Math.max(at.end, at.start + 1) - Number(a.dataset.start)))
  return r
}

export interface TextPick {
  start: number
  end: number
}

/** Converts a DOM point (node + offset) into a position in the text, using data-start/data-end. */
function pointOffset(root: HTMLElement, node: Node, offset: number): number | undefined {
  if (node.nodeType === Node.TEXT_NODE) {
    const span = node.parentElement?.closest<HTMLElement>('[data-start]')
    return span && root.contains(span) ? Number(span.dataset.start) + offset : undefined
  }
  const el = node as HTMLElement
  const own = el.closest<HTMLElement>('[data-start]')
  if (own) return offset === 0 ? Number(own.dataset.start) : Number(own.dataset.end)
  // Between paragraphs: the start of the next piece or, if there is none, the end of the last one before.
  const next = el.childNodes[offset]
  for (const span of spansOf(root)) if (next && (next === span || next.contains(span) || next.compareDocumentPosition(span) & Node.DOCUMENT_POSITION_FOLLOWING)) return Number(span.dataset.start)
  const inside = [...spansOf(el)].at(-1) ?? [...spansOf(root)].at(-1)
  return inside && Number(inside.dataset.end)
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
  return end > start ? { start, end } : null
}
