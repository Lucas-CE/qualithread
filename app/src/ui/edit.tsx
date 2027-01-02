// Reusable editing pieces: code finder, fields that save on their own and a delete button with inline
// confirmation.

import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from '../qdpx/model.ts'
import type { Command } from '../store/ops.ts'
import { codeColor, codePath } from './helpers.ts'
import { locale, tr } from '../i18n.ts'

/** What the interface needs to edit. */
export interface Edit {
  run: (cmd: Command | null) => void
  userId?: string
  /** recently used codes, most recent first */
  recentCodeIds: string[]
  touchCode: (codeId: string) => void
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/**
 * Keyboard code finder: typing filters, ↑↓ chooses, Enter applies, Esc closes.
 * If there is no code with that exact name, it offers to create it.
 */
export function CodePicker({
  p,
  exclude = [],
  onPick,
  onCreate,
  onClose,
  placeholder = tr('Find or create a code…', 'Buscar o crear código…'),
  codableOnly = true,
}: {
  p: Project
  exclude?: string[]
  onPick: (codeId: string) => void
  /** if missing, it does not offer to create new codes */
  onCreate?: (name: string) => void
  onClose: () => void
  placeholder?: string
  /** only codes that are applied to quotes (not categories) */
  codableOnly?: boolean
}) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDivElement>(null)

  const options = useMemo(() => {
    const nq = norm(q)
    const all = Object.values(p.codes).filter((c) => (c.isCodable || !codableOnly) && !exclude.includes(c.id))
    const hits = nq ? all.filter((c) => norm(c.name).includes(nq)) : all
    // First the ones that start with what was typed, then alphabetical.
    return hits
      .sort((a, b) => Number(norm(b.name).startsWith(nq)) - Number(norm(a.name).startsWith(nq)) || a.name.localeCompare(b.name, locale))
      .slice(0, 50)
  }, [p, q, exclude, codableOnly])
  const exact = Object.values(p.codes).some((c) => norm(c.name) === norm(q))
  const canCreate = !!onCreate && q.trim().length > 0 && !exact
  const total = options.length + (canCreate ? 1 : 0)
  const sel = Math.min(i, Math.max(0, total - 1))

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [onClose])

  useEffect(() => {
    ref.current?.querySelector('.picker-opt.on')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const choose = (k: number) => {
    if (k < options.length) onPick(options[k].id)
    else if (canCreate) onCreate!(q.trim())
  }

  return (
    <div className="picker" ref={ref} onMouseDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <input
        autoFocus
        value={q}
        placeholder={placeholder}
        onChange={(e) => {
          setQ(e.target.value)
          setI(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setI(Math.min(sel + 1, total - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setI(Math.max(sel - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (total) choose(sel)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            onClose()
          }
        }}
      />
      <ul className="picker-list">
        {options.map((c, k) => (
          <li key={c.id}>
            <button className={`picker-opt${k === sel ? ' on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => choose(k)}>
              <span className="dot" style={{ ['--c' as string]: codeColor(c) }} />
              <span className="label">{c.name}</span>
              {c.parentId && <span className="path">{codePath(p, c)}</span>}
            </button>
          </li>
        ))}
        {canCreate && (
          <li>
            <button className={`picker-opt create${sel === options.length ? ' on' : ''}`} onMouseEnter={() => setI(options.length)} onClick={() => choose(options.length)}>
              {tr(<><Plus size={13} /> Create code “{q.trim()}”</>, <><Plus size={13} /> Crear código «{q.trim()}»</>)}
            </button>
          </li>
        )}
        {total === 0 && <li className="muted small picker-empty">{tr('Type the name of a code.', 'Escribe el nombre de un código.')}</li>}
      </ul>
    </div>
  )
}

/**
 * Local state of a text field that saves on leaving the field or after a second without typing.
 * If the value changes from outside (e.g. with undo) and the field is not focused, it is updated.
 */
function useDraft(value: string, commit: (v: string) => void, delay = 1000) {
  const [draft, setDraft] = useState(value)
  const [prev, setPrev] = useState(value)
  const [focused, setFocused] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const latest = useRef({ value, commit })
  useEffect(() => {
    latest.current = { value, commit }
  })

  if (value !== prev && !focused) {
    setPrev(value)
    setDraft(value)
  }

  const pendingDraft = useRef<string | null>(null)
  const flush = (v: string) => {
    window.clearTimeout(timer.current)
    pendingDraft.current = null
    if (v !== latest.current.value) latest.current.commit(v)
  }
  // Closing or reloading the page right after typing: what is pending is saved at once, and the browser asks before
  // leaving, which gives the save time to finish. Switching to another tab or window also saves.
  useEffect(() => {
    const saveNow = () => {
      const v = pendingDraft.current
      if (v === null || v === latest.current.value) return false
      window.clearTimeout(timer.current)
      pendingDraft.current = null
      latest.current.commit(v)
      return true
    }
    const onLeave = (e: BeforeUnloadEvent) => {
      if (saveNow()) e.preventDefault()
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveNow()
    }
    window.addEventListener('beforeunload', onLeave)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('beforeunload', onLeave)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])
  // If the field disappears with an unsaved change, it is saved anyway.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      const v = pendingDraft.current
      if (v !== null && v !== latest.current.value) latest.current.commit(v)
    },
    [],
  )

  return {
    value: draft,
    onFocus: () => setFocused(true),
    onChange: (v: string) => {
      setDraft(v)
      pendingDraft.current = v
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => flush(v), delay)
    },
    onBlur: () => {
      setFocused(false)
      flush(draft)
      setPrev(draft)
    },
  }
}

export function DraftInput({
  value,
  onCommit,
  className,
  placeholder,
  required,
  autoFocus,
  onDone,
}: {
  value: string
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  /** if left empty, it goes back to the previous value */
  required?: boolean
  autoFocus?: boolean
  /** after leaving the field */
  onDone?: () => void
}) {
  const d = useDraft(value, (v) => {
    if (required && !v.trim()) return
    onCommit(required ? v.trim() : v)
  })
  return (
    <input
      className={className}
      value={d.value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onFocus={d.onFocus}
      onChange={(e) => d.onChange(e.target.value)}
      onBlur={() => {
        if (required && !d.value.trim()) d.onChange(value)
        d.onBlur()
        onDone?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
      }}
    />
  )
}

export function DraftTextarea({
  value,
  onCommit,
  className,
  placeholder,
  rows = 3,
}: {
  value: string
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  rows?: number
}) {
  const d = useDraft(value, onCommit)
  return (
    <textarea
      className={className}
      value={d.value}
      placeholder={placeholder}
      rows={rows}
      onFocus={d.onFocus}
      onChange={(e) => d.onChange(e.target.value)}
      onBlur={d.onBlur}
      onClick={(e) => e.stopPropagation()}
    />
  )
}

/** Delete button that asks for confirmation in place (no pop-up windows). */
export function ConfirmDelete({ label = tr('Delete', 'Eliminar'), question, onConfirm }: { label?: string; question: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!asking) {
    return (
      <button
        className="ghost danger small"
        onClick={(e) => {
          e.stopPropagation()
          setAsking(true)
        }}
      >
        {label}
      </button>
    )
  }
  return (
    <span className="confirm" onClick={(e) => e.stopPropagation()}>
      <span>{question}</span>
      <button
        className="danger small"
        onClick={() => {
          setAsking(false)
          onConfirm()
        }}
      >
        {tr('Yes, delete', 'Sí, eliminar')}
      </button>
      <button className="ghost small" onClick={() => setAsking(false)}>
        {tr('Cancel', 'Cancelar')}
      </button>
    </span>
  )
}
