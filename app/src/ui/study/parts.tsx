// Pieces shared by the screens of the study (Question, Read, Findings, Write and the search).

import { ChevronDown, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { citation, said } from '../../analysis/chapter.ts'
import { anchorKey } from '../../qdpx/anchors.ts'
import type { Project, Source } from '../../qdpx/model.ts'
import { docLabel, splitSources, statusOf, type Finding } from '../../store/study.ts'
import { locale, tr } from '../../i18n.ts'
import type { Go } from '../nav.ts'
import './study.css'

/**
 * Three columns: list, what is being worked on and its details. In medium windows the details go under it; on a phone
 * the list hides behind a button with its name. `sheet`: in narrow windows the details stay stuck to the bottom,
 * because they belong to something chosen in the text.
 */
export function Frame({ left, leftLabel, right, sheet = false, className = '', children }: { left: ReactNode; leftLabel: string; right?: ReactNode; sheet?: boolean; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={`study${right ? '' : ' no-right'}${sheet ? ' with-sheet' : ''}`}>
      <button className="study-left-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {leftLabel} <ChevronDown size={15} />
      </button>
      {/* Choosing something in the list closes it on a phone. */}
      <aside className={`study-left${open ? ' open' : ''}`} onClick={(e) => (e.target as HTMLElement).closest('[data-leads]') && setOpen(false)}>
        {left}
      </aside>
      <main className={`study-main ${className}`}>{children}</main>
      {right && <aside className="study-right">{right}</aside>}
    </div>
  )
}

/** Phrases marked in a document (the same passage counts once, however many quotes it arrived as). */
export function countPhrases(p: Project, s: Source): number {
  return new Set(s.selectionIds.map((id) => p.selections[id]).filter((q) => q && q.anchor.kind !== 'whole').map(anchorKey)).size
}

const FILTER_FROM = 15

/** Interviews and other files, with how many phrases are marked in each one. */
export function Material({ p, go, activeId, adding }: { p: Project; go: Go; activeId?: string; adding?: boolean }) {
  const [filter, setFilter] = useState('')
  const f = filter.trim().toLowerCase()
  const { interviews, others } = splitSources(p)
  const row = (s: Source) => (
    <li key={s.id}>
      <button data-leads className={`doc-row${s.id === activeId ? ' on' : ''}`} aria-current={s.id === activeId || undefined} title={s.name} onClick={() => go({ tab: 'documentos', sourceId: s.id })}>
        <span>{docLabel(s)}</span>
        <span className="n">{countPhrases(p, s).toLocaleString(locale)}</span>
      </button>
    </li>
  )
  const list = (all: Source[]) => <ul className="doc-rows">{all.filter((s) => !f || s.name.toLowerCase().includes(f)).map(row)}</ul>
  return (
    <>
      <div className="row-head">
        <h4>{tr('Interviews', 'Entrevistas')}</h4>
        {interviews.length > 0 && <small>{tr('phrases', 'frases')}</small>}
      </div>
      {p.sourceOrder.length >= FILTER_FROM && <input className="field slim" value={filter} placeholder={tr('Filter by name', 'Filtrar por nombre')} aria-label={tr('Filter by name', 'Filtrar por nombre')} onChange={(e) => setFilter(e.target.value)} />}
      {interviews.length ? list(interviews) : <p className="quiet">{tr('None yet.', 'Todavía ninguna.')}</p>}
      {others.length > 0 && (
        <>
          <h4 className="again">{tr('Other files', 'Otros')}</h4>
          {list(others)}
        </>
      )}
      <button data-leads className={`lk-btn strong${adding ? ' on' : ''}`} onClick={() => go({ tab: 'documentos', add: true })}>
        {tr('+ Add files', '+ Agregar archivos')}
      </button>
    </>
  )
}

/** “3 phrases do not fit”, “To review”… */
export function statusText(f: Finding): string {
  switch (statusOf(f)) {
    case 'unexplained':
      return tr('Your explanation is missing', 'Falta tu explicación')
    case 'against':
      return f.against.length === 1 ? tr('1 phrase does not fit', '1 frase no calza') : tr(`${f.against.length} phrases do not fit`, `${f.against.length} frases no calzan`)
    case 'review':
      return tr('To review', 'Por revisar')
    case 'done':
      return tr('Reviewed', 'Revisado')
  }
}

/** “November 3”, with the year only if it is not this one. */
export function day(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

/** “Ana”, “Ana and Pedro”, “Ana, Pedro and Rosa”. */
export function listNames(names: string[], last = tr('and', 'y')): string {
  const and = last === 'y' && /^h?i(?!e)/i.test(names.at(-1) ?? '') ? 'e' : last
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`
}

/** A phrase with who said it and the note written on it. */
export function PhraseBody({ p, id, extra }: { p: Project; id: string; extra?: string }) {
  const note = p.selections[id]?.description?.trim()
  return (
    <>
      <span className="phrase-text">{said(p, id)}</span>
      <small>
        {citation(p, id)}
        {note && ` · ${tr('Your note:', 'Tu nota:')} ${note}`}
        {extra && ` · ${extra}`}
      </small>
    </>
  )
}

/** The last button pressed and what was around it. */
let pressed: { text: string; around: Element[] } | undefined
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as Element | null)?.closest?.('button')
    if (!b) return
    const around: Element[] = []
    for (let x = b.parentElement; x && x !== document.body; x = x.parentElement) around.push(x)
    pressed = { text: b.textContent, around }
  },
  true,
)
/** When what a button opened in its place is closed, the focus goes back to that button instead of getting lost. */
export function useFocusBack() {
  const [from] = useState(() => pressed)
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        if (!from || (document.activeElement && document.activeElement !== document.body)) return
        for (const x of from.around) {
          if (!x.isConnected) continue
          const b = [...x.querySelectorAll('button')].find((y) => y.textContent === from.text)
          if (b) return b.focus({ preventScroll: true })
        }
      })
    },
    [from],
  )
}

/** One-line question with its button: Enter accepts, Esc cancels. The text grows with what is written. */
export function AskLine({ label, placeholder, cta, initial = '', onDone, onCancel }: { label: string; placeholder?: string; cta: string; initial?: string; onDone: (text: string) => void; onCancel?: () => void }) {
  useFocusBack()
  const [text, setText] = useState(initial)
  return (
    <form
      className="ask-line"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onDone(text.trim())
      }}
    >
      <label>
        {label && <span>{label}</span>}
        <GrowingText
          autoFocus
          label={label || placeholder}
          value={text}
          placeholder={placeholder}
          onChange={setText}
          onEnter={() => text.trim() && onDone(text.trim())}
          onEscape={onCancel}
        />
      </label>
      <div className="ask-buttons">
        <button type="submit" className="primary small" disabled={!text.trim()}>
          {cta}
        </button>
        {onCancel && (
          <button type="button" className="ghost small" onClick={onCancel}>
            {tr('Cancel', 'Cancelar')}
          </button>
        )}
      </div>
    </form>
  )
}

/** Text field as tall as what is written in it. */
export function GrowingText({
  value,
  onChange,
  onEnter,
  onEscape,
  onBlur,
  className = 'field',
  label,
  placeholder,
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  /** if given, Enter does this instead of a new line */
  onEnter?: () => void
  onEscape?: () => void
  onBlur?: () => void
  className?: string
  label?: string
  placeholder?: string
  autoFocus?: boolean
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`
    }
    fit()
    void document.fonts?.ready.then(fit)
    let width = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [value])
  return (
    <textarea
      ref={ref}
      rows={1}
      className={`growing ${className}`}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && onEnter && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault()
          onEnter()
        } else if (e.key === 'Escape' && onEscape) {
          e.preventDefault()
          e.stopPropagation()
          onEscape()
        }
      }}
    />
  )
}

/** A title that is edited in place: it saves with Enter or on leaving it; left empty, it goes back. */
export function EditableTitle({ value, label, className, onSave }: { value: string; label: string; className: string; onSave: (v: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const drop = useRef(false)
  return (
    <GrowingText
      className={`title-field ${className}`}
      label={label}
      value={draft ?? value}
      onChange={setDraft}
      onEnter={() => (document.activeElement as HTMLElement | null)?.blur()}
      onEscape={() => {
        drop.current = true
        ;(document.activeElement as HTMLElement | null)?.blur()
      }}
      onBlur={() => {
        if (!drop.current && draft?.trim() && draft.trim() !== value) onSave(draft.trim())
        drop.current = false
        setDraft(null)
      }}
    />
  )
}

export function CloseButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button className="icon-btn" aria-label={label} title={label} onClick={onClick}>
      <X size={15} />
    </button>
  )
}
