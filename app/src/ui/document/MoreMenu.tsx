// “⋯” menu for rare or destructive actions (correct, delete): out of sight until asked for.

import { ChevronDown, MoreHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

export interface MoreItem {
  label: string
  icon?: LucideIcon
  /** short explanation under the name */
  hint?: string
  danger?: boolean
  /** a line above it separates it from the previous ones */
  separated?: boolean
  /** it is where the person is now */
  current?: boolean
  onSelect: () => void
}

/** text: shows a word with an arrow instead of the three dots. */
export function MoreMenu({ label, items, text, on }: { label: string; items: MoreItem[]; text?: string; on?: boolean }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const close = (focusButton: boolean) => {
    setOpen(false)
    if (focusButton) btnRef.current?.focus()
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const all = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? (i + 1) % all.length : (i - 1 + all.length) % all.length
      all[next]?.focus()
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      all[e.key === 'Home' ? 0 : all.length - 1]?.focus()
    } else if (e.key === 'Tab') close(false)
  }

  return (
    <div className="more-menu" ref={ref}>
      <button
        ref={btnRef}
        className={text ? `more-text-btn${on ? ' on' : ''}` : 'icon-btn more-btn'}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {text ? (
          <>
            <span>{text}</span> <ChevronDown size={14} />
          </>
        ) : (
          <MoreHorizontal size={16} />
        )}
      </button>
      {open && (
        <div className="more-pop" role="menu" aria-label={label} ref={listRef} onKeyDown={onKey}>
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              aria-current={it.current || undefined}
              className={`more-item${it.danger ? ' is-danger' : ''}${it.separated ? ' is-separated' : ''}${it.current ? ' is-current' : ''}`}
              onClick={() => {
                close(false)
                it.onSelect()
              }}
            >
              {it.icon && <it.icon size={15} className="more-ico" />}
              <span className="more-text">
                <span>{it.label}</span>
                {it.hint && <span className="more-hint">{it.hint}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
