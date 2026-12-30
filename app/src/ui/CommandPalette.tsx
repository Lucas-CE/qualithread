// Search palette (⌘K): jumps to any document, code, memo or group, searches the quotes and runs frequent
// actions, all from the keyboard. It also understands the ATLAS.ti names ("Query Tool",
// "code-document table") and leads to the equivalent here (see equivalences.ts).

import { ArrowRightLeft, Ban, Brain, Download, FileText, Grid3x3, History, LayoutDashboard, Layers, LifeBuoy, NotebookPen, Plus, Quote, Search, Sparkles, Table2, Waypoints, WholeWord, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { searchTexts } from '../analysis/autocode.ts'
import { filterQuotes, fold, quoteText } from '../analysis/query.ts'
import type { Project } from '../qdpx/model.ts'
import { searchEquivalences, type Equivalence } from './equivalences.ts'
import { codeColor, codePath } from './helpers.ts'
import type { Go, Nav } from './nav.ts'
import { openReport } from './reportDialog.ts'
import { locale, tr } from '../i18n.ts'

interface Item {
  key: string
  group: string
  label: string
  /** extra words it can be found by (besides the label) */
  keywords?: string
  detail?: string
  color?: string
  /** 'dot' = dot in the color of the code */
  icon: LucideIcon | 'dot'
  run: () => void
}

const MAX_PER_GROUP = 6

export function CommandPalette({
  p,
  go,
  onClose,
  actions,
  onEquivalence,
}: {
  p: Project
  go: Go
  onClose: () => void
  actions: { newCode: () => void; newMemo: () => void; newGroup: () => void; newNetwork: () => void }
  /** leads to the equivalent of something from ATLAS.ti (a screen, a menu or, if it does not exist, the table of equivalents) */
  onEquivalence: (e: Equivalence) => void
}) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)

  const items = useMemo(() => {
    const needle = fold(q.trim())
    const match = (s: string) => !needle || fold(s).includes(needle)
    const nav = (n: Nav) => () => go(n)
    const out: Item[] = []
    const add = (list: Item[]) => out.push(...list.slice(0, needle ? MAX_PER_GROUP : 4))

    const actionItems: Item[] = [
      { key: 'a-doc', group: tr('Actions', 'Acciones'), icon: Plus, label: tr('Add documents', 'Agregar documentos'), run: nav({ tab: 'documentos', add: true }) },
      { key: 'a-code', group: tr('Actions', 'Acciones'), icon: Plus, label: tr('New code', 'Nuevo código'), run: actions.newCode },
      { key: 'a-memo', group: tr('Actions', 'Acciones'), icon: Plus, label: tr('New memo', 'Nuevo memo'), run: actions.newMemo },
      { key: 'a-group', group: tr('Actions', 'Acciones'), icon: Plus, label: tr('New group', 'Nuevo grupo'), run: actions.newGroup },
      { key: 'a-net', group: tr('Actions', 'Acciones'), icon: Plus, label: tr('New network', 'Nueva red'), run: actions.newNetwork },
      { key: 'a-auto', group: tr('Actions', 'Acciones'), icon: Sparkles, label: tr('Auto-code (search and code across all interviews)', 'Autocodificar (buscar y codificar en todas las entrevistas)'), run: nav({ tab: 'analisis', view: 'autocodificar' }) },
      { key: 'a-significado', group: tr('Actions', 'Acciones'), icon: Brain, label: tr('Search by meaning (passages similar to a sentence or a code)', 'Buscar por significado (fragmentos parecidos a una frase o a un código)'), run: nav({ tab: 'analisis', view: 'significado' }) },
      { key: 'a-words', group: tr('Actions', 'Acciones'), icon: WholeWord, label: tr('Word frequency (cloud)', 'Frecuencia de palabras (nube)'), run: nav({ tab: 'analisis', view: 'palabras' }) },
      { key: 'a-table', group: tr('Actions', 'Acciones'), icon: Table2, label: tr('Table of codes by document', 'Tabla de códigos por documento'), run: nav({ tab: 'analisis', view: 'tabla' }) },
      { key: 'a-cooc', group: tr('Actions', 'Acciones'), icon: Grid3x3, label: tr('Code co-occurrence', 'Co-ocurrencia de códigos'), run: nav({ tab: 'analisis', view: 'coocurrencia' }) },
      { key: 'a-rep', group: tr('Actions', 'Acciones'), icon: Download, label: tr('Reports in Word or Excel', 'Informes en Word o Excel'), run: nav({ tab: 'analisis', view: 'informes' }) },
      { key: 'a-hist', group: tr('Actions', 'Acciones'), icon: History, label: tr('Change history (log)', 'Historial de cambios (bitácora)'), run: nav({ tab: 'analisis', view: 'historial' }) },
      { key: 'a-home', group: tr('Actions', 'Acciones'), icon: LayoutDashboard, label: tr('Project overview', 'Portada del proyecto'), run: nav({ tab: 'resumen' }) },
      {
        key: 'a-equiv',
        group: tr('Actions', 'Acciones'),
        icon: ArrowRightLeft,
        label: tr('Coming from ATLAS.ti: where everything is', 'Vengo de ATLAS.ti: dónde quedó cada cosa'),
        keywords: tr('equivalents help atlas.ti', 'equivalencias ayuda atlas.ti'),
        run: nav({ tab: 'equivalencias' }),
      },
      { key: 'a-report', group: tr('Actions', 'Acciones'), icon: LifeBuoy, label: tr('Report a problem (copy a diagnosis, without your data)', 'Reportar un problema (copiar un diagnóstico, sin tus datos)'), run: openReport },
    ]
    // First, if the name of something from ATLAS.ti was typed, its equivalent here (with the name from there next
    // to it, to learn the new one). With a single word, only a few, so they do not cover the codes or documents.
    if (needle.length >= 3) {
      const eqs = searchEquivalences(q, { byHere: false }).slice(0, /\s/.test(needle) ? 5 : 3)
      out.push(
        ...eqs.map((e): Item =>
          'none' in e.spot
            ? { key: `e-${e.id}`, group: tr('Coming from ATLAS.ti', 'Vengo de ATLAS.ti'), icon: Ban, label: tr(`${e.atlas}: not available here yet`, `${e.atlas}: todavía no existe aquí`), detail: tr('see the closest thing', 'ver lo más parecido'), run: () => onEquivalence(e) }
            : { key: `e-${e.id}`, group: tr('Coming from ATLAS.ti', 'Vengo de ATLAS.ti'), icon: ArrowRightLeft, label: e.here, detail: tr(`in ATLAS.ti: ${e.atlas}`, `en ATLAS.ti: ${e.atlas}`), run: () => onEquivalence(e) },
        ),
      )
    }
    // Then the actions that match what was typed, and searching for it in the quotes.
    add(actionItems.filter((a) => match(a.label) || (!!a.keywords && match(a.keywords))))
    if (needle) {
      out.push({
        key: 'a-search',
        group: tr('Actions', 'Acciones'),
        icon: Search,
        label: tr(`Search for “${q.trim()}” in all quotes`, `Buscar «${q.trim()}» en todas las citas`),
        run: nav({ tab: 'analisis', view: 'citas', filter: { text: q.trim() } }),
      })
    }
    add(
      Object.values(p.codes)
        .filter((c) => match(c.name))
        .sort((a, b) => a.name.localeCompare(b.name, locale))
        .map((c) => ({ key: `c-${c.id}`, group: tr('Codes', 'Códigos'), icon: 'dot', color: codeColor(c), label: c.name, detail: codePath(p, c), run: nav({ tab: 'codigos', codeId: c.id }) })),
    )
    add(
      p.sourceOrder
        .map((id) => p.sources[id])
        .filter((s) => match(s.name))
        .map((s) => ({ key: `d-${s.id}`, group: tr('Documents', 'Documentos'), icon: FileText, label: s.name, run: nav({ tab: 'documentos', sourceId: s.id }) })),
    )
    add(
      Object.values(p.notes)
        .filter((n) => match(n.name) || (needle.length > 2 && match(n.text)))
        .map((n) => ({ key: `m-${n.id}`, group: 'Memos', icon: NotebookPen, label: n.name, run: nav({ tab: 'memos', noteId: n.id }) })),
    )
    add(
      Object.values(p.sets)
        .filter((g) => match(g.name))
        .map((g) => ({ key: `g-${g.id}`, group: tr('Groups', 'Grupos'), icon: Layers, label: g.name, run: nav({ tab: 'grupos', setId: g.id }) })),
    )
    add(
      Object.values(p.graphs)
        .filter((g) => match(g.name))
        .map((g) => ({ key: `r-${g.id}`, group: tr('Networks', 'Redes'), icon: Waypoints, label: g.name, run: nav({ tab: 'redes', graphId: g.id }) })),
    )
    if (needle.length > 2) {
      // Only the ones shown are built (a large project can have thousands of matches).
      add(
        filterQuotes(p, { text: q.trim() }).slice(0, MAX_PER_GROUP).map((s) => {
          const t = quoteText(p, s).replace(/\s+/g, ' ')
          return {
            key: `q-${s.id}`,
            group: tr('Quotes', 'Citas'),
            icon: Quote,
            label: t.length > 90 ? `${t.slice(0, 90)}…` : t,
            detail: p.sources[s.sourceId]?.name,
            run: nav({ tab: 'documentos', sourceId: s.sourceId, selectionId: s.id }),
          }
        }),
      )
      add(
        searchTexts(p, q, MAX_PER_GROUP).map((h) => {
          const text = p.sources[h.sourceId].text!
          const from = Math.max(0, h.start - 30)
          return {
            key: `t-${h.sourceId}-${h.start}`,
            group: tr('In the text of the documents', 'En el texto de los documentos'),
            icon: FileText,
            label: `${from ? '…' : ''}${text.slice(from, h.end + 50).replace(/\s+/g, ' ').trim()}${h.end + 50 < text.length ? '…' : ''}`,
            detail: p.sources[h.sourceId].name,
            run: nav({ tab: 'documentos', sourceId: h.sourceId, at: { start: h.start, end: h.end } }),
          }
        }),
      )
    }
    return out
  }, [p, q, go, actions, onEquivalence])

  const sel = Math.min(i, Math.max(0, items.length - 1))
  useEffect(() => {
    listRef.current?.querySelector('.pal-item.on')?.scrollIntoView({ block: 'nearest' })
  }, [sel])

  const choose = (k: number) => {
    const it = items[k]
    if (!it) return
    onClose()
    it.run()
  }

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label={tr('Search', 'Buscar')} onMouseDown={(e) => e.stopPropagation()}>
        <div className="pal-input">
          <Search size={18} />
          <input
            autoFocus
            value={q}
            placeholder={tr('Search documents, codes, quotes, actions… or the name you used in ATLAS.ti', 'Buscar documentos, códigos, citas, acciones… o el nombre que usabas en ATLAS.ti')}
            onChange={(e) => {
              setQ(e.target.value)
              setI(0)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setI(Math.min(sel + 1, items.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setI(Math.max(sel - 1, 0))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                choose(sel)
              } else if (e.key === 'Escape') {
                e.preventDefault()
                onClose()
              }
            }}
          />
        </div>
        <ul className="pal-list" ref={listRef}>
          {items.length === 0 && <li className="muted small pal-empty">{tr(<>Nothing matches “{q}”.</>, <>Nada coincide con «{q}».</>)}</li>}
          {items.map((it, k) => {
            const head = k === 0 || items[k - 1].group !== it.group
            return (
              <li key={it.key}>
                {head && <p className="pal-group">{it.group}</p>}
                <button className={`pal-item${k === sel ? ' on' : ''}`} onMouseEnter={() => setI(k)} onClick={() => choose(k)}>
                  <span className="pal-icon">{it.icon === 'dot' ? <span className="dot" style={{ ['--c' as string]: it.color }} /> : <it.icon size={15} />}</span>
                  <span className="label">{it.label}</span>
                  {it.detail && <span className="path">{it.detail}</span>}
                </button>
              </li>
            )
          })}
        </ul>
        <p className="pal-foot muted small">
          <kbd>↑</kbd> <kbd>↓</kbd> {tr('move ·', 'moverse ·')} <kbd>Enter</kbd> {tr('open ·', 'abrir ·')} <kbd>Esc</kbd> {tr('close · also with', 'cerrar · también con')} <kbd>/</kbd>
        </p>
      </div>
    </div>
  )
}
