// What a phrase is about (its labels) and what it is used for (the findings): the two pickers of the reading panel.

import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fold } from '../../analysis/query.ts'
import type { Code, Project, Source } from '../../qdpx/model.ts'
import { findingsOf, type Stance } from '../../store/study.ts'
import { codeColor, codePath, codesOf } from '../helpers.ts'
import { locale, tr } from '../../i18n.ts'
import { AskLine, useFocusBack } from '../study/parts.tsx'

/** How many labels are offered when none has been used in this document yet. */
const FIRST = 7

/** The labels used in a document, the most used first. */
export function labelsIn(p: Project, source: Source): Code[] {
  const n = new Map<string, number>()
  for (const id of source.selectionIds) if (p.selections[id]) for (const c of codesOf(p, p.selections[id])) n.set(c.id, (n.get(c.id) ?? 0) + 1)
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => p.codes[id])
}

/** Finds or creates a label. Without typing anything it offers the ones of this document; the rest are one click away. */
export function LabelPicker({
  p,
  source,
  exclude = [],
  recent,
  onPick,
  onCreate,
  onEscape,
  focus = false,
}: {
  p: Project
  source: Source
  exclude?: string[]
  recent: string[]
  onPick: (codeId: string) => void
  onCreate: (name: string) => void
  onEscape: () => void
  focus?: boolean
}) {
  useFocusBack()
  const [q, setQ] = useState('')
  const [i, setI] = useState(-1)
  const [all, setAll] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const needle = fold(q.trim())

  const { options, hidden } = useMemo(() => {
    const free = Object.values(p.codes)
      .filter((c) => c.isCodable && !exclude.includes(c.id))
      .sort((a, b) => a.name.localeCompare(b.name, locale))
    if (needle) {
      const starts = (c: Code) => (fold(c.name) === needle ? 2 : Number(fold(c.name).startsWith(needle)))
      return { options: free.filter((c) => fold(c.name).includes(needle)).sort((a, b) => starts(b) - starts(a)).slice(0, 40), hidden: 0 }
    }
    const first = [...labelsIn(p, source), ...recent.map((id) => p.codes[id])].filter((c, k, list) => c && list.indexOf(c) === k && free.includes(c))
    const shown = first.length ? first : free.slice(0, FIRST)
    const rest = free.filter((c) => !shown.includes(c))
    return { options: all ? [...shown, ...rest] : shown, hidden: all ? 0 : rest.length }
  }, [p, source, exclude, recent, needle, all])

  const canCreate = !!needle && !Object.values(p.codes).some((c) => fold(c.name) === needle)
  const first = canCreate ? 1 : 0
  const total = options.length + first
  // Enter does what was typed: that label or, if there is none with that name, a new one (it goes first). A label that
  // only looks like it has to be chosen. With nothing typed, Enter must not choose one by accident.
  const sel = Math.min(i < 0 && needle ? 0 : i, total - 1)
  useEffect(() => {
    box.current?.querySelector('.opt.on')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const choose = (k: number) => {
    if (canCreate && k === 0) onCreate(q.trim())
    else if (k >= first && k < total) onPick(options[k - first].id)
  }

  return (
    <div className="label-picker" ref={box}>
      <input
        className="field slim"
        // On a phone the keyboard would cover the text just selected.
        autoFocus={focus && !!window.matchMedia?.('(pointer: fine)').matches}
        value={q}
        placeholder={tr('Find or create a label', 'Buscar o crear una etiqueta')}
        aria-label={tr('Find or create a label', 'Buscar o crear una etiqueta')}
        onChange={(e) => {
          setQ(e.target.value)
          setI(-1)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setI(Math.max(0, Math.min(sel + (e.key === 'ArrowDown' ? 1 : -1), total - 1)))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            choose(sel)
          } else if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            if (q) setQ('')
            else onEscape()
          }
        }}
      />
      <ul className="opts">
        {canCreate && (
          <li>
            <button className={`opt create${sel === 0 ? ' on' : ''}`} onClick={() => onCreate(q.trim())}>
              <Plus size={14} />
              <span>{tr(`Create “${q.trim()}”`, `Crear «${q.trim()}»`)}</span>
            </button>
          </li>
        )}
        {options.map((c, k) => (
          <li key={c.id}>
            <button className={`opt${k + first === sel ? ' on' : ''}`} title={codePath(p, c) || undefined} onClick={() => onPick(c.id)}>
              <span className="dot" style={{ ['--c' as string]: codeColor(c) }} />
              <span>
                {c.name}
                {needle && c.parentId && <small>{codePath(p, c)}</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {hidden > 0 && !needle && (
        <button className="lk-btn" onClick={() => setAll(true)}>
          {hidden === 1 ? tr('See the other label', 'Ver la otra etiqueta') : tr(`See the other ${hidden} labels`, `Ver las otras ${hidden} etiquetas`)}
        </button>
      )}
    </div>
  )
}

/** Two buttons: whether a phrase supports the finding or does not fit. */
export function StanceButtons({ value, onChange, about }: { value?: Stance; onChange: (s: Stance) => void; about: string }) {
  const one = (s: Stance, label: string) => (
    <button className={`stance ${s}${value === s ? ' on' : ''}`} aria-pressed={value === s} onClick={() => value !== s && onChange(s)}>
      {label}
    </button>
  )
  return (
    <div className="stances" role="group" aria-label={about}>
      {one('support', tr('Supports it', 'Lo sostiene'))}
      {one('against', tr('Does not fit', 'No calza'))}
    </div>
  )
}

/** Chooses a finding for a phrase and says whether it supports it, or writes a new one with it. */
export function FindingPicker({ p, exclude = [], onPick, onCreate, onCancel }: { p: Project; exclude?: string[]; onPick: (findingId: string, s: Stance) => void; onCreate: (claim: string) => void; onCancel: () => void }) {
  const findings = findingsOf(p).filter((f) => !exclude.includes(f.id))
  const [writing, setWriting] = useState(findings.length === 0)
  if (writing) {
    return (
      <AskLine
        label={tr('What did you find? One thing per finding.', '¿Qué encontraste? Una sola cosa por hallazgo.')}
        placeholder={tr('For example: what wears them out is the paperwork.', 'Por ejemplo: lo que más cansa es el papeleo.')}
        cta={tr('Create with this phrase', 'Crear con esta frase')}
        onDone={onCreate}
        onCancel={() => (findings.length ? setWriting(false) : onCancel())}
      />
    )
  }
  return (
    <div className="finding-picker">
      {findings.map((f) => (
        <div key={f.id} className="finding-option">
          <p>{f.claim}</p>
          <StanceButtons about={f.claim} onChange={(s) => onPick(f.id, s)} />
        </div>
      ))}
      <div className="links">
        <button className="lk-btn strong" onClick={() => setWriting(true)}>
          {tr('+ New finding', '+ Nuevo hallazgo')}
        </button>
        <button className="lk-btn calm" onClick={onCancel}>
          {tr('Cancel', 'Cancelar')}
        </button>
      </div>
    </div>
  )
}
