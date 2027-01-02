// Search (⌘K): where something is said, in the interviews and in what the person wrote, and in which interviews it does
// not appear. It also finds the other screens and understands the ATLAS.ti names (see equivalences.ts).

import { Search } from 'lucide-react'
import { useDeferredValue, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { citation, phraseText, quoted } from '../../analysis/chapter.ts'
import { findHits, foldAligned, parseTerms, type Hit } from '../../analysis/autocode.ts'
import { onePerPassage } from '../../analysis/passages.ts'
import { fold, paragraphAt } from '../../analysis/query.ts'
import type { Project, Selection, Source } from '../../qdpx/model.ts'
import { timeAt } from '../../qdpx/transcripts.ts'
import { docLabel, findingsOf, isQuestionLine, peopleOf, plainNotes, splitSources } from '../../store/study.ts'
import { searchEquivalences, type Equivalence } from '../equivalences.ts'
import { formatMs } from '../helpers.ts'
import type { Go, Nav } from '../nav.ts'
import { openReport } from '../reportDialog.ts'
import { locale, tr } from '../../i18n.ts'
import { Frame, listNames, Material } from './parts.tsx'

/** Rows shown of each file before “N more in this file” */
const PER_INTERVIEW = 3
const MAX_FILES = 40
const MAX_OTHERS = 8

interface Row {
  key: string
  text: ReactNode
  detail?: string
  run: () => void
}

/** The transcripts of audio and video are searched like any other text, each one as if it were a document. */
function withTranscripts(p: Project): { all: Project; owner: Map<string, Source> } {
  const owner = new Map<string, Source>()
  const sources: Record<string, Source> = { ...p.sources }
  const sourceOrder = p.sourceOrder.flatMap((id) => [
    id,
    ...(p.sources[id]?.transcripts ?? []).flatMap((t) => {
      if (t.text === undefined) return []
      sources[t.id] = { ...p.sources[id], id: t.id, kind: 'text', text: t.text }
      owner.set(t.id, p.sources[id])
      return [t.id]
    }),
  ])
  return { all: { ...p, sources, sourceOrder }, owner }
}

export function SearchView({
  p,
  go,
  initial,
  onClose,
  actions,
  onEquivalence,
}: {
  p: Project
  go: Go
  initial: string
  onClose: () => void
  actions: { newCode: () => void; newMemo: () => void; newGroup: () => void; newNetwork: () => void }
  /** leads to the equivalent of something from ATLAS.ti (a screen, a menu or, if it does not exist, the table) */
  onEquivalence: (e: Equivalence) => void
}) {
  const [q, setQ] = useState(initial)
  const late = useDeferredValue(q).trim()
  const [opened, setOpened] = useState<string[]>([])
  const box = useRef<HTMLDivElement>(null)
  const { all, owner } = useMemo(() => withTranscripts(p), [p])
  const terms = useMemo(() => parseTerms(late), [late])
  const needle = fold(late)
  const matches = (s: string) => !!needle && fold(s).includes(needle)
  const open = (n: Nav) => () => {
    // Coming back shows the same results.
    go({ tab: 'buscar', q: late })
    go(n)
  }

  const byFile = useMemo(() => {
    const map = new Map<string, Hit[]>()
    for (const h of findHits(all, { terms: late, unit: 'oracion' })) map.set(h.sourceId, [...(map.get(h.sourceId) ?? []), h])
    return [...map]
  }, [all, late])

  const { interviews } = splitSources(p)
  const isInterview = new Set(interviews.map((s) => s.id))
  const sourceOf = (id: string) => owner.get(id) ?? p.sources[id]
  const found = new Set(byFile.map(([id]) => sourceOf(id).id))
  const people = peopleOf(p)
  const without = interviews.filter((s) => !found.has(s.id))

  /** A phrase already marked where the word is. */
  const markedAt = (h: Hit): Selection | undefined => {
    const s = sourceOf(h.sourceId)
    const inTranscript = owner.has(h.sourceId)
    return s.selectionIds
      .map((id) => p.selections[id])
      .find((x) => {
        const a = x?.anchor
        if (!a || (inTranscript ? a.kind !== 'transcript' || a.transcriptId !== h.sourceId : a.kind !== 'text')) return false
        return 'start' in a && a.start !== undefined && a.end !== undefined && h.matches.some((m) => m.start >= a.start! && m.end <= a.end!)
      })
  }
  const hitRow = (h: Hit): Row => {
    const text = all.sources[h.sourceId].text!
    const s = sourceOf(h.sourceId)
    const t = s.transcripts.find((x) => x.id === h.sourceId)
    const mark = markedAt(h)
    const lineStart = text.lastIndexOf('\n', h.start - 1) + 1
    const lineEnd = text.indexOf('\n', h.start)
    const ms = t && timeAt(t, h.start)
    const where = t ? (ms === undefined ? tr('transcript', 'transcripción') : formatMs(ms)) : tr(`paragraph ${paragraphAt(text, h.start)}`, `párrafo ${paragraphAt(text, h.start)}`)
    const state = mark ? tr('Already marked', 'Ya marcada') : isQuestionLine(all.sources[h.sourceId], text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd)) ? tr("Interviewer's question", 'Pregunta del entrevistador') : tr('Not marked', 'Sin marcar')
    return {
      key: `${h.sourceId}-${h.start}`,
      text: <Snippet text={text.slice(h.start, h.end).replace(/\s/g, ' ')} at={h.matches.map((m) => [m.start - h.start, m.end - h.start])} />,
      detail: [docLabel(s), where, state].join(' · '),
      run: open({ tab: 'documentos', sourceId: s.id, ...(mark ? { selectionId: mark.id } : { at: { start: h.start, end: h.end, ...(t ? { transcriptId: t.id } : {}) } }) }),
    }
  }

  const written = useMemo((): Row[] => {
    if (!needle) return []
    const one = onePerPassage(p)
    const count = new Map<string, number>()
    for (const c of Object.values(one.codings)) count.set(c.codeId, (count.get(c.codeId) ?? 0) + 1)
    return [
      ...findingsOf(p)
        .filter((f) => matches(f.claim) || matches(f.explanation))
        .map((f) => ({ key: f.id, text: <Found text={f.claim} q={late} />, detail: tr('Finding', 'Hallazgo'), run: open({ tab: 'hallazgos', findingId: f.id }) })),
      ...Object.values(p.codes)
        .filter((c) => matches(c.name))
        .map((c) => {
          const n = count.get(c.id) ?? 0
          return { key: c.id, text: <Found text={c.name} q={late} />, detail: n === 1 ? tr('Label · 1 phrase', 'Etiqueta · 1 frase') : tr(`Label · ${n.toLocaleString(locale)} phrases`, `Etiqueta · ${n.toLocaleString(locale)} frases`), run: open({ tab: 'codigos', codeId: c.id }) }
        }),
      ...Object.values(one.selections)
        .filter((s) => s.description && matches(s.description))
        .map((s) => ({ key: s.id, text: <Found text={s.description!} q={late} />, detail: tr(`Your note on ${quoted(short(phraseText(p, s.id)))} · ${citation(p, s.id)}`, `Tu nota en ${quoted(short(phraseText(p, s.id)))} · ${citation(p, s.id)}`), run: open({ tab: 'documentos', sourceId: s.sourceId, selectionId: s.id }) })),
      ...plainNotes(p)
        .filter((n) => matches(n.name) || matches(n.text))
        .map((n) => ({ key: n.id, text: <Found text={n.name} q={late} />, detail: 'Memo', run: open({ tab: 'memos', noteId: n.id }) })),
    ]
  }, [p, late]) // eslint-disable-line react-hooks/exhaustive-deps

  const places: [string, () => void, string?][] = [
    [tr('Add files', 'Agregar archivos'), open({ tab: 'documentos', add: true })],
    [tr('New label', 'Nueva etiqueta'), actions.newCode, tr('code', 'código')],
    [tr('New memo', 'Nuevo memo'), actions.newMemo],
    [tr('New group', 'Nuevo grupo'), actions.newGroup],
    [tr('New network', 'Nueva red'), actions.newNetwork],
    [tr('Auto-code: label many sentences at once', 'Autocodificar: poner una etiqueta a muchas oraciones de una vez'), open({ tab: 'analisis', view: 'autocodificar' })],
    [tr('Search by meaning: what says the same in other words', 'Buscar por significado: lo que dice lo mismo con otras palabras'), open({ tab: 'analisis', view: 'significado' })],
    [tr('Word frequency (cloud)', 'Frecuencia de palabras (nube)'), open({ tab: 'analisis', view: 'palabras' })],
    [tr('Table of labels by document', 'Tabla de etiquetas por documento'), open({ tab: 'analisis', view: 'tabla' }), tr('codes', 'códigos')],
    [tr('Labels that appear together (co-occurrence)', 'Etiquetas que aparecen juntas (co-ocurrencia)'), open({ tab: 'analisis', view: 'coocurrencia' }), tr('codes', 'códigos')],
    [tr('Reports in Word or Excel', 'Informes en Word o Excel'), open({ tab: 'analisis', view: 'informes' })],
    [tr('Change history (log)', 'Historial de cambios (bitácora)'), open({ tab: 'analisis', view: 'historial' })],
    [tr('Project and copies', 'Proyecto y copias'), open({ tab: 'resumen' }), tr('backup', 'respaldo')],
    [tr('Coming from ATLAS.ti: where everything is', 'Vengo de ATLAS.ti: dónde quedó cada cosa'), open({ tab: 'equivalencias' }), tr('equivalents help', 'equivalencias ayuda')],
    [tr('Report a problem', 'Reportar un problema'), openReport, tr('help error', 'ayuda error')],
  ]
  const rest: Row[] = [
    ...(needle.length >= 3
      ? searchEquivalences(late, { byHere: false })
          .slice(0, 3)
          .map((e): Row => ({
            key: `e-${e.id}`,
            text: 'none' in e.spot ? tr(`${e.atlas}: not available here yet`, `${e.atlas}: todavía no existe aquí`) : e.here,
            detail: 'none' in e.spot ? tr('See the closest thing', 'Ver lo más parecido') : tr(`In ATLAS.ti: ${e.atlas}`, `En ATLAS.ti: ${e.atlas}`),
            run: () => onEquivalence(e),
          }))
      : []),
    ...places.filter(([label, , more]) => !needle || matches(label) || (more && matches(more))).map(([label, run], i): Row => ({ key: `a-${i}`, text: label, run })),
    ...(needle
      ? [
          ...p.sourceOrder.map((id) => p.sources[id]).filter((s) => s && matches(s.name)).map((s): Row => ({ key: s.id, text: <Found text={s.name} q={late} />, detail: tr('File', 'Archivo'), run: open({ tab: 'documentos', sourceId: s.id }) })),
          ...Object.values(p.sets).filter((g) => matches(g.name)).map((g): Row => ({ key: g.id, text: <Found text={g.name} q={late} />, detail: tr('Group', 'Grupo'), run: open({ tab: 'grupos', setId: g.id }) })),
          ...Object.values(p.graphs).filter((g) => matches(g.name)).map((g): Row => ({ key: g.id, text: <Found text={g.name} q={late} />, detail: tr('Network', 'Red'), run: open({ tab: 'redes', graphId: g.id }) })),
        ]
      : []),
  ].slice(0, needle ? MAX_OTHERS : undefined)

  const onKeys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const stops = [...(box.current?.querySelectorAll<HTMLElement>('.find input, .result') ?? [])]
    const at = stops.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    e.preventDefault()
    stops[Math.max(0, Math.min(stops.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus()
  }

  const row = (r: Row) => (
    <button key={r.key} className="box-row result" onClick={r.run}>
      <p>{r.text}</p>
      {r.detail && <small>{r.detail}</small>}
    </button>
  )
  const searching = terms.length > 0
  const pictures = p.sourceOrder.some((id) => p.sources[id]?.kind === 'picture')

  const right = searching ? (
    <>
      <h4>{tr('Where it does not appear', 'Dónde no aparece')}</h4>
      {interviews.length === 0 ? (
        <p className="quiet">{tr('There are no interviews yet.', 'Todavía no hay entrevistas.')}</p>
      ) : without.length === 0 ? (
        <p>{tr('It is in every interview.', 'Está en todas las entrevistas.')}</p>
      ) : (
        <>
          <p>
            {without.length === interviews.length
              ? tr(`${quoted(late)} is not in any interview.`, `${quoted(late)} no está en ninguna entrevista.`)
              : without.length === 1
                ? tr(`${quoted(late)} is not in the interview with ${people.get(without[0].id)}.`, `${quoted(late)} no está en la entrevista de ${people.get(without[0].id)}.`)
                : tr(`${quoted(late)} is not in the interviews with ${listNames(without.map((s) => people.get(s.id)!), 'or')}.`, `${quoted(late)} no está en las entrevistas de ${listNames(without.map((s) => people.get(s.id)!), 'ni')}.`)}
          </p>
          <p className="tip">{tr('They may say it in another way. Try another word or read those interviews.', 'Puede que lo digan de otra forma. Prueba con otra palabra o lee esas entrevistas.')}</p>
        </>
      )}
      {pictures && <small className="aside-note">{tr('It does not search inside photos.', 'Dentro de las fotos no se busca.')}</small>}
    </>
  ) : undefined

  return (
    <Frame left={<Material p={p} go={go} />} leftLabel={tr('Interviews and files', 'Entrevistas y archivos')} right={right} className="search-page">
      <div ref={box} onKeyDown={onKeys}>
        <div className="find">
          <Search size={18} />
          <input
            autoFocus
            value={q}
            onFocus={(e) => e.target.select()}
            placeholder={tr('Search for a word', 'Buscar una palabra')}
            aria-label={tr('Search in the whole project', 'Buscar en todo el proyecto')}
            onChange={(e) => {
              setQ(e.target.value)
              setOpened([])
            }}
          />
          <button className="lk-btn calm" onClick={onClose}>
            {tr('Close ×', 'Cerrar ×')}
          </button>
        </div>
        {searching && (
          <section>
            <div className="row-head">
              <h2>{tr('In your interviews and files', 'En tus entrevistas y archivos')}</h2>
              {byFile.length > 0 && <small>{tr('Click one to read it in its place', 'Toca una para leerla en su lugar')}</small>}
            </div>
            <div className="box tight">
              {byFile.slice(0, MAX_FILES).flatMap(([id, hits]) => {
                const few = isInterview.has(sourceOf(id).id) ? PER_INTERVIEW : 1
                const shown = opened.includes(id) ? hits : hits.slice(0, few)
                const more = hits.length - shown.length
                return [
                  ...shown.map((h) => row(hitRow(h))),
                  ...(more ? [row({ key: `more-${id}`, text: <span className="more-here">{tr(`${more} more in ${docLabel(sourceOf(id))}`, `${more} más en ${docLabel(sourceOf(id))}`)}</span>, run: () => setOpened([...opened, id]) })] : []),
                ]
              })}
              {byFile.length === 0 && <p className="box-row quiet">{tr(`Nobody says ${quoted(late)}.`, `Nadie dice ${quoted(late)}.`)}</p>}
              {byFile.length > MAX_FILES && <p className="box-row quiet">{tr(`And in ${byFile.length - MAX_FILES} more files.`, `Y en ${byFile.length - MAX_FILES} archivos más.`)}</p>}
            </div>
          </section>
        )}
        {written.length > 0 && (
          <section>
            <h2>{tr('In what you wrote', 'En lo que escribiste')}</h2>
            <div className="box tight">{written.slice(0, 30).map(row)}</div>
          </section>
        )}
        {rest.length > 0 && (
          <section>
            <h2>{needle ? tr('In the rest of the app', 'En el resto de la app') : tr('You can also go to', 'También puedes ir a')}</h2>
            <div className="box tight">{rest.map(row)}</div>
          </section>
        )}
      </div>
    </Frame>
  )
}

const short = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s)

/** Longest sentence shown whole; a table of a PDF can be one endless “sentence”. */
const WHOLE = 220
function Snippet({ text, at }: { text: string; at: [number, number][] }) {
  if (text.length <= WHOLE || !at.length) return <Marked text={text} at={at} />
  const a = Math.max(0, text.lastIndexOf(' ', Math.max(0, at[0][0] - 60)))
  const cut = text.indexOf(' ', Math.max(at[0][1], a + 160))
  const b = cut < 0 ? text.length : cut
  const before = a ? '…' : ''
  return <Marked text={`${before}${text.slice(a, b)}${b < text.length ? '…' : ''}`} at={at.filter((m) => m[1] <= b).map(([x, y]) => [x - a + before.length, y - a + before.length])} />
}

/** Text with the matches in yellow. */
function Marked({ text, at }: { text: string; at: [number, number][] }) {
  const out: ReactNode[] = []
  let from = 0
  for (const [a, b] of at) {
    out.push(text.slice(from, a), <mark key={a}>{text.slice(a, b)}</mark>)
    from = b
  }
  return (
    <>
      {out}
      {text.slice(from)}
    </>
  )
}
function Found({ text, q }: { text: string; q: string }) {
  const folded = foldAligned(text)
  const needle = foldAligned(q)
  const i = needle ? folded.indexOf(needle) : -1
  return i < 0 ? text : <Marked text={text} at={[[i, i + needle.length]]} />
}
