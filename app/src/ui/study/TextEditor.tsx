// Editor of what the person writes: paragraphs with bold, italics, headings, quotes from books and footnotes, plus two
// things that come from the project and cannot be rewritten by hand: figures ({{facts}}) and phrases of the interviews.
// The page is built node by node (never from HTML) and read back to the plain text of analysis/chapter.ts.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import { citation, factText, parseText, said, writeText, type Inline, type Paragraph } from '../../analysis/chapter.ts'
import type { Project } from '../../qdpx/model.ts'
import type { Placed } from '../../store/study.ts'
import { tr } from '../../i18n.ts'
import { GrowingText } from './parts.tsx'

export interface EditorHandle {
  format: (what: 'bold' | 'italic' | 'heading' | 'excerpt') => void
  addNote: () => void
  insertFact: (key: string) => void
  insertPhrases: (ids: string[]) => void
}

const SAVE_AFTER_MS = 900
const TAG = { p: 'p', heading: 'h3', excerpt: 'blockquote' } as const
const BLOCKS = /^(P|DIV|H[1-6]|BLOCKQUOTE|UL|OL|LI|PRE|SECTION|ARTICLE)$/

// ───────────────────────── text → page ─────────────────────────

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const x = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) x.setAttribute(k, v)
  x.append(...children)
  return x
}

const showFact = (p: Project, key: string) => factText(p, key) ?? '…'
const factNode = (p: Project, key: string) => el('span', { class: 'fact', contenteditable: 'false', 'data-fact': key, title: tr('It comes from your project and updates itself', 'Viene de tu proyecto y se actualiza solo') }, showFact(p, key))
const noteNode = (text: string) => el('sup', { class: 'footnote', contenteditable: 'false', role: 'button', 'data-note': text, title: text })

function inlineNode(p: Project, x: Inline): Node {
  if (x.t === 'fact') return factNode(p, x.key)
  if (x.t === 'note') return noteNode(x.text)
  let n: Node = document.createTextNode(x.text)
  if (x.i) n = el('i', {}, n)
  if (x.b) n = el('b', {}, n)
  return n
}

function phraseNode(p: Project, id: string): HTMLElement {
  const act = (name: string, label: string, sign: string) => el('button', { type: 'button', 'data-act': name, title: label, 'aria-label': label, tabindex: '-1' }, sign)
  return el(
    'figure',
    { class: 'placed', contenteditable: 'false', 'data-q': id },
    el('p', {}, el('span', { class: 'fact' }, said(p, id))),
    el('figcaption', {}, citation(p, id)),
    el('span', { class: 'placed-tools' }, act('up', tr('Move up', 'Subir'), '↑'), act('down', tr('Move down', 'Bajar'), '↓'), act('out', tr('Take it out of the text', 'Sacarla del texto'), '×')),
  )
}

const emptyParagraph = () => el('p', {}, el('br'))

function build(p: Project, text: string, placed: Placed[]): Node[] {
  const paragraphs = parseText(text)
  const out: Node[] = []
  const put = (from: number, to: number) => out.push(...placed.filter((x) => x.after >= from && x.after < to && p.selections[x.q]).map((x) => phraseNode(p, x.q)))
  paragraphs.forEach((x, k) => {
    put(k, k + 1)
    out.push(el(TAG[x.kind], {}, ...x.inline.map((i) => inlineNode(p, i))))
  })
  put(paragraphs.length, Infinity)
  // There must always be somewhere to keep writing.
  if (!(out.at(-1) instanceof HTMLParagraphElement)) out.push(emptyParagraph())
  return out
}

// ───────────────────────── page → text ─────────────────────────

/** Whatever the browser left there, as paragraphs; `place` is called for each phrase with the paragraphs before it. */
function read(root: HTMLElement): { text: string; placed: Placed[] } {
  const paragraphs: Paragraph[] = []
  const placed: Placed[] = []
  let current: Paragraph | null = null
  const close = () => {
    if (current?.inline.some((x) => x.t !== 'text' || x.text.trim())) paragraphs.push(current)
    current = null
  }
  const add = (x: Inline, kind: Paragraph['kind']) => {
    current ??= { kind, inline: [] }
    const last = current.inline.at(-1)
    if (x.t === 'text' && last?.t === 'text' && !!last.b === !!x.b && !!last.i === !!x.i) last.text += x.text
    else current.inline.push({ ...x })
  }
  const walk = (node: Node, kind: Paragraph['kind'], b: boolean, i: boolean) => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child.textContent ?? '').replace(/[\u200b\ufeff]/g, '').replace(/\u00a0/g, ' ')
        if (text) add({ t: 'text', text, ...(b ? { b } : {}), ...(i ? { i } : {}) }, kind)
      } else if (child instanceof HTMLElement) {
        const { q, fact, note } = child.dataset
        if (q) {
          close()
          placed.push({ q, after: paragraphs.length })
        } else if (fact) add({ t: 'fact', key: fact }, kind)
        else if (note !== undefined) {
          if (note.trim()) add({ t: 'note', text: note }, kind)
        } else if (child.tagName === 'BR') {
          if (child.nextSibling) add({ t: 'text', text: '\n' }, kind)
        } else if (BLOCKS.test(child.tagName)) {
          close()
          walk(child, child.tagName === 'BLOCKQUOTE' ? 'excerpt' : /^H\d$/.test(child.tagName) ? 'heading' : kind, b, i)
          close()
        } else walk(child, kind, b || /^(B|STRONG)$/.test(child.tagName), i || /^(I|EM)$/.test(child.tagName))
      }
    }
  }
  walk(root, 'p', false, false)
  close()
  return { text: writeText(paragraphs), placed }
}

const keyOf = (text: string, placed: Placed[]) => JSON.stringify([text, placed.map((x) => [x.q, x.after])])

/** How much text there is before the cursor, to leave it there after drawing the text again. */
function lengthBefore(root: HTMLElement): number | undefined {
  const sel = window.getSelection()
  if (!sel?.rangeCount || !root.contains(sel.anchorNode)) return undefined
  const r = document.createRange()
  r.setStart(root, 0)
  r.setEnd(sel.getRangeAt(0).startContainer, sel.getRangeAt(0).startOffset)
  return r.toString().length
}
function caretTo(root: HTMLElement, at: number) {
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const sel = window.getSelection()
  let left = at
  let last: Text | undefined
  while (texts.nextNode()) {
    const n = texts.currentNode as Text
    if (!n.parentElement?.closest('[contenteditable=false]')) {
      last = n
      if (left <= n.length) break
    }
    left -= n.length
  }
  if (last) sel?.collapse(last, Math.min(Math.max(left, 0), last.length))
  else sel?.collapse(root.querySelector('p') ?? root, 0)
}

// ───────────────────────── component ─────────────────────────

export function TextEditor({
  p,
  text,
  placed = NONE,
  label,
  placeholder,
  onChange,
  onFocus,
  ref,
}: {
  p: Project
  text: string
  /** phrases placed between the paragraphs */
  placed?: Placed[]
  label: string
  placeholder: string
  onChange: (text: string, placed: Placed[]) => void
  onFocus?: () => void
  ref?: Ref<EditorHandle>
}) {
  const root = useRef<HTMLDivElement>(null)
  const shown = useRef<string | null>(null)
  const dirty = useRef(false)
  const timer = useRef(0)
  /** last place of the cursor here, to insert at after clicking a button somewhere else */
  const caret = useRef<globalThis.Range | null>(null)
  const change = useRef(onChange)
  const [note, setNote] = useState<{ el: HTMLElement; n: number } | null>(null)
  const opened = useRef(0)
  const [empty, setEmpty] = useState(false)

  useEffect(() => {
    change.current = onChange
  })

  const save = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!dirty.current || !root.current) return
    dirty.current = false
    const now = read(root.current)
    const key = keyOf(now.text, now.placed)
    if (key === shown.current) return
    shown.current = key
    change.current(now.text, now.placed)
  }, [])
  const touched = useCallback(
    (at: 'soon' | 'now' = 'soon') => {
      dirty.current = true
      const r = root.current
      if (r) setEmpty(!r.textContent?.trim() && !r.querySelector('[data-q],[data-note]'))
      window.clearTimeout(timer.current)
      if (at === 'now') save()
      else timer.current = window.setTimeout(save, SAVE_AFTER_MS)
    },
    [save],
  )

  // What arrives from outside (undo, a phrase placed from the side) is drawn again; what was just written here is not.
  const key = keyOf(text, placed)
  useLayoutEffect(() => {
    const r = root.current
    if (!r || shown.current === key) return
    shown.current = key
    dirty.current = false
    caret.current = null
    const at = document.activeElement === r ? lengthBefore(r) : undefined
    r.replaceChildren(...build(p, text, placed))
    if (at !== undefined) caretTo(r, at)
    setEmpty(!text.trim() && !placed.length)
    setNote(null)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps

  // Figures and phrases say what the project says now.
  useLayoutEffect(() => {
    for (const f of root.current?.querySelectorAll<HTMLElement>('[data-fact]') ?? []) {
      const now = showFact(p, f.dataset.fact!)
      if (f.textContent !== now) f.textContent = now
    }
    for (const f of root.current?.querySelectorAll<HTMLElement>('[data-q]') ?? []) {
      const id = f.dataset.q!
      if (!p.selections[id]) continue
      const phrase = f.querySelector('.fact')
      const where = f.querySelector('figcaption')
      if (phrase && phrase.textContent !== said(p, id)) phrase.textContent = said(p, id)
      if (where && where.textContent !== citation(p, id)) where.textContent = citation(p, id)
    }
  }, [p])

  // Nothing written is lost when leaving the screen, switching tabs or closing the window.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && save()
    const onLeave = (e: BeforeUnloadEvent) => {
      if (!dirty.current) return
      save()
      e.preventDefault()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('beforeunload', onLeave)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('beforeunload', onLeave)
    }
  }, [save])
  // The node is still there when the effect of the layout is cleaned up; later it would be too late to read it.
  useLayoutEffect(() => {
    const node = root.current
    return () => {
      root.current = node
      save()
    }
  }, [save])

  const openNote = (el: HTMLElement) => {
    // One that was left without writing anything does not stay as a number with nothing behind.
    if (note && note.el !== el && !note.el.dataset.note?.trim()) note.el.remove()
    setNote({ el, n: ++opened.current })
  }
  const remember = () => {
    const sel = window.getSelection()
    if (sel?.rangeCount && root.current?.contains(sel.anchorNode)) caret.current = sel.getRangeAt(0).cloneRange()
  }
  const back = () => {
    const r = root.current!
    r.focus({ preventScroll: true })
    const sel = window.getSelection()!
    if (caret.current && r.contains(caret.current.startContainer)) {
      sel.removeAllRanges()
      sel.addRange(caret.current)
    } else {
      // Without a cursor, at the end of the last paragraph with something in it.
      const last = [...r.children].filter((x) => !(x as HTMLElement).dataset.q)
      sel.selectAllChildren(last.filter((x) => x.textContent?.trim()).at(-1) ?? last.at(-1) ?? r)
      sel.collapseToEnd()
    }
  }
  /** The paragraph (or phrase) at the top level where the cursor is. */
  const blockAt = (): HTMLElement | undefined => {
    let n: Node | null = caret.current && root.current?.contains(caret.current.startContainer) ? caret.current.startContainer : null
    while (n && n.parentNode !== root.current) n = n.parentNode
    return n instanceof HTMLElement ? n : undefined
  }
  const insertInline = (node: HTMLElement) => {
    back()
    const sel = window.getSelection()!
    const at = sel.getRangeAt(0)
    at.collapse(false)
    // Next to a figure or a footnote, never inside it.
    const inside = (at.startContainer instanceof Element ? at.startContainer : at.startContainer.parentElement)?.closest('[data-fact],[data-note]')
    if (inside) at.setStartAfter(inside)
    at.collapse(true)
    at.insertNode(node)
    at.setStartAfter(node)
    at.collapse(true)
    sel.removeAllRanges()
    sel.addRange(at)
    remember()
  }

  useImperativeHandle(ref, () => ({
    format(what) {
      back()
      if (what === 'bold' || what === 'italic') document.execCommand(what)
      else {
        const tag = TAG[what]
        const now = blockAt()
        document.execCommand('formatBlock', false, now?.tagName.toLowerCase() === tag ? 'p' : tag)
      }
      touched()
    },
    addNote() {
      const n = noteNode('')
      insertInline(n)
      openNote(n)
    },
    insertFact(k) {
      save()
      insertInline(factNode(p, k))
      touched('now')
    },
    insertPhrases(ids) {
      // What was being written is one change and the phrase another: undoing takes out only the phrase.
      save()
      const r = root.current!
      const at = blockAt()
      const nodes = ids.map((id) => phraseNode(p, id))
      if (at) at.after(...nodes)
      else {
        const written = [...r.children].filter((x) => (x as HTMLElement).dataset.q || x.textContent?.trim()).at(-1)
        if (written) written.after(...nodes)
        else r.prepend(...nodes)
      }
      if (r.lastElementChild instanceof HTMLElement && r.lastElementChild.dataset.q) r.append(emptyParagraph())
      touched('now')
      nodes.at(-1)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    },
  }))

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement
    const sup = t.closest<HTMLElement>('[data-note]')
    if (sup) return openNote(sup)
    const act = t.closest<HTMLElement>('[data-act]')?.dataset.act
    const figure = t.closest<HTMLElement>('[data-q]')
    if (!act || !figure) return
    save()
    if (act === 'up') figure.previousElementSibling?.before(figure)
    else if (act === 'down') figure.nextElementSibling?.after(figure)
    else figure.remove()
    touched('now')
  }

  return (
    <div className="text-editor">
      <div
        ref={root}
        className={`written${empty ? ' unwritten' : ''}`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label={label}
        data-placeholder={placeholder}
        onInput={() => {
          // Deleting everything also deletes the paragraph: without one, the browser writes loose text.
          if (root.current && !root.current.firstElementChild && !root.current.textContent) root.current.append(emptyParagraph())
          touched()
        }}
        onFocus={() => {
          document.execCommand('defaultParagraphSeparator', false, 'p')
          document.execCommand('styleWithCSS', false, 'false')
          onFocus?.()
        }}
        // Undoing goes through the changes of the project: the browser does not know about the phrases and figures put
        // here with a button, and would undo what was written before them.
        data-undo="project"
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) save()
        }}
        onKeyUp={remember}
        onMouseUp={remember}
        onBlur={() => {
          save()
        }}
        onClick={onClick}
        onPaste={(e) => {
          e.preventDefault()
          const plain = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n').replace(/\n{2,}/g, '\n').trim()
          if (plain) document.execCommand('insertText', false, plain)
        }}
        onDrop={(e) => e.preventDefault()}
      />
      {note && (
        <NoteField
          key={note.n}
          text={note.el.dataset.note ?? ''}
          onWrite={(v) => {
            note.el.dataset.note = v.trim()
            note.el.title = v.trim()
            touched()
          }}
          onLeave={save}
          onDone={(v) => {
            if (!v?.trim()) note.el.remove()
            else {
              note.el.dataset.note = v.trim()
              note.el.title = v.trim()
            }
            const place = document.createRange()
            if (note.el.isConnected) {
              place.setStartAfter(note.el)
              caret.current = place
            }
            setNote(null)
            touched('now')
            back()
          }}
        />
      )}
    </div>
  )
}
const NONE: Placed[] = []

/** What is typed is already in the text, so leaving without “Done” loses nothing. */
function NoteField({ text, onWrite, onLeave, onDone }: { text: string; onWrite: (v: string) => void; onLeave: () => void; onDone: (v?: string) => void }) {
  const [v, setV] = useState(text)
  return (
    <div className="note-edit">
      <label>
        <span>{tr('Footnote', 'Nota al pie')}</span>
        <GrowingText autoFocus value={v} onChange={(x) => {
            setV(x)
            onWrite(x)
          }} onBlur={onLeave} onEnter={() => onDone(v)} onEscape={() => onDone(text)} placeholder={tr('For example: the reference of a book.', 'Por ejemplo: la referencia de un libro.')} />
      </label>
      <div className="ask-buttons">
        <button className="primary small" onClick={() => onDone(v)}>
          {tr('Done', 'Listo')}
        </button>
        <button className="ghost small" onClick={() => onDone()}>
          {tr('Remove the note', 'Quitar la nota')}
        </button>
      </div>
    </div>
  )
}

/** Buttons of the text. They do not take the cursor away from it. */
export function FormatBar({ editor, children }: { editor: () => EditorHandle | null | undefined; children?: React.ReactNode }) {
  const b = (label: string, title: string, run: (e: EditorHandle) => void, className = '') => (
    <button
      type="button"
      className={className}
      title={title}
      aria-label={title}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        const e = editor()
        if (e) run(e)
      }}
    >
      {label}
    </button>
  )
  return (
    <div className="format-bar" role="toolbar" aria-label={tr('Text format', 'Formato del texto')}>
      {b(tr('B', 'N'), tr('Bold', 'Negrita'), (e) => e.format('bold'), 'is-bold')}
      {b(tr('I', 'C'), tr('Italics', 'Cursiva'), (e) => e.format('italic'), 'is-italic')}
      {b(tr('Heading', 'Título'), tr('Turn the paragraph into a heading', 'Convertir el párrafo en título'), (e) => e.format('heading'))}
      {b(tr('Quote', 'Cita'), tr('Quote from a book or an article', 'Cita de un libro o artículo'), (e) => e.format('excerpt'))}
      {b(tr('Footnote', 'Nota al pie'), tr('Add a footnote', 'Agregar una nota al pie'), (e) => e.addNote())}
      {children}
    </div>
  )
}
