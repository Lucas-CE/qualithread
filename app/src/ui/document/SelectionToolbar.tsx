import { useEffect, useRef, useState } from 'react'
import { tr } from '../../i18n.ts'
import type { Code, Project } from '../../qdpx/model.ts'
import { CodePicker } from '../edit.tsx'
import { CodeSuggestions } from './CodeSuggestions.tsx'
import { codeColor } from '../helpers.ts'
import type { TextPick } from './HighlightedText.tsx'

/**
 * Toolbar that appears over the selected text (or the marked region or segment). `follow`: instead of closing when the
 * page scrolls, it is placed again next to what this returns (the segment is in the fixed player, and the transcript
 * scrolls by itself while playing); `below`: it goes under what was marked if it fits (it does not cover the player).
 * `focusKey`: if it is not 0, “Code…” takes the focus (when opened with the keyboard; each new value, again).
 */
export function SelectionToolbar({
  p,
  pickRect,
  selected,
  recent,
  onCode,
  onSuggested,
  onCreateCode,
  onFree,
  onClose,
  follow,
  below: preferBelow,
  focusKey = 0,
}: {
  p: Project
  pickRect: TextPick['rect']
  selected: string
  recent: string[]
  onCode: (codeId: string) => void
  /** code chosen from those suggested by the local AI (it is noted in the history) */
  onSuggested?: (codeId: string, evidence: string) => void
  onCreateCode: (name: string) => void
  onFree: () => void
  onClose: () => void
  follow?: () => TextPick['rect'] | null
  below?: boolean
  focusKey?: number
}) {
  const [picking, setPicking] = useState(false)
  const [, setScrolled] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  const codeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (focusKey) codeRef.current?.focus({ preventScroll: true })
  }, [focusKey])

  // It closes when the text scrolls, with Esc or on a click outside. Scrolling of the code list itself (which moves by
  // itself to show the highlighted option) does not count.
  useEffect(() => {
    const onScroll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return
      if (follow) setScrolled((n) => n + 1)
      else onClose()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [onClose, follow])

  const rect = follow?.() ?? pickRect
  const inVivo = selected.replace(/\s+/g, ' ').trim()
  const inVivoName = inVivo.length > 60 ? `${inVivo.slice(0, 60)}…` : inVivo
  const recentCodes = recent.map((id) => p.codes[id]).filter((c): c is Code => !!c && c.isCodable).slice(0, 3)
  const below = rect.top < 140 || (!!preferBelow && rect.bottom + 320 < window.innerHeight)
  const style = {
    left: Math.max(12, Math.min(rect.left, window.innerWidth - 380)),
    top: below ? rect.bottom + 8 : undefined,
    bottom: below ? undefined : window.innerHeight - rect.top + 8,
  }

  return (
    <div className="sel-toolbar" style={style} ref={ref} onMouseDown={(e) => e.preventDefault()}>
      {picking ? (
        <CodePicker p={p} onPick={onCode} onCreate={onCreateCode} onClose={() => setPicking(false)} />
      ) : (
        <>
          <button ref={codeRef} className="primary small" onClick={() => setPicking(true)} title={tr('Choose or create a code', 'Elegir o crear un código')}>
            {tr('Code…', 'Codificar…')}
          </button>
          {recentCodes.map((c) => (
            <button key={c.id} className="code-chip" style={{ ['--c' as string]: codeColor(c) }} onClick={() => onCode(c.id)} title={tr('Recently used code', 'Código usado recién')}>
              {c.name}
            </button>
          ))}
          {inVivoName && (
            <button className="ghost small" onClick={() => onCreateCode(inVivoName)} title={tr(`Create the code “${inVivoName}” from the selected text`, `Crear el código «${inVivoName}» con el texto seleccionado`)}>
              {tr('In vivo', 'In vivo')}
            </button>
          )}
          <button className="ghost small" onClick={onFree} title={tr('Quote with no code', 'Cita sin código')}>
            {tr('Free quote', 'Cita libre')}
          </button>
          {onSuggested && inVivo.length >= 3 && <CodeSuggestions p={p} text={selected} onPick={onSuggested} />}
        </>
      )}
    </div>
  )
}
