// Write: the findings as a chapter, in the order the person wants, on a page that is later saved as Word.

import { ChevronDown, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from 'react'
import { annexTitle, citation, FACT_LABEL, factText, leftOut, methodText, said } from '../../analysis/chapter.ts'
import type { Project } from '../../qdpx/model.ts'
import { chapterOf, cmdAddSection, cmdDeleteStudyNote, cmdSetOrder, cmdUpdateFinding, cmdWriteSection, findingsOf, METHOD, methodTitle, pendingAgainst, peopleOf, statusOf, type Finding, type Part } from '../../store/study.ts'
import { MoreMenu } from '../document/MoreMenu.tsx'
import type { Edit } from '../edit.tsx'
import type { Go } from '../nav.ts'
import { tr } from '../../i18n.ts'
import { AskLine, EditableTitle, Frame, listNames, statusText } from './parts.tsx'
import { FormatBar, TextEditor, type EditorHandle } from './TextEditor.tsx'

const titleOf = (x: Part) => (x.kind === 'finding' ? x.finding.claim : (x.note?.name ?? methodTitle()))

export function ChapterView({ p, go, edit, part }: { p: Project; go: Go; edit: Edit; part?: string }) {
  const ctx = { userId: edit.userId }
  const parts = chapterOf(p)
  const findings = findingsOf(p)
  const number = new Map(findings.map((f, i) => [f.id, i + 1]))
  const [chosen, setActive] = useState(part ?? parts.find((x) => x.kind === 'finding')?.id ?? METHOD)
  const active = parts.find((x) => x.id === chosen) ?? parts[0]
  const editors = useRef(new Map<string, EditorHandle>())
  const paper = useRef<HTMLDivElement>(null)
  /** while it scrolls to what was chosen in the outline, the scroll itself does not choose */
  const quiet = useRef(0)

  const section = (id: string) => paper.current?.querySelector<HTMLElement>(`[data-part="${CSS.escape(id)}"]`)
  const open = (id: string, smooth = true) => {
    quiet.current = Date.now() + 900
    setActive(id)
    section(id)?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' })
  }
  useEffect(() => {
    if (part) open(part, false)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // The side shows the phrases of the part being read or written.
  useEffect(() => {
    const onScroll = (e: Event) => {
      const box = e.target
      if (!(box instanceof HTMLElement) || !paper.current || !box.contains(paper.current) || Date.now() < quiet.current) return
      const top = box.getBoundingClientRect().top
      const all = [...paper.current.querySelectorAll<HTMLElement>('[data-part]')]
      const writing = all.find((x) => x.contains(document.activeElement))
      const at = writing?.getBoundingClientRect()
      if (at && at.bottom > top + 60 && at.top < top + box.clientHeight - 60) return setActive(writing!.dataset.part!)
      const here = all.filter((x) => x.getBoundingClientRect().top < top + 220).at(-1) ?? all[0]
      if (here) setActive(here.dataset.part!)
    }
    window.addEventListener('scroll', onScroll, true)
    return () => window.removeEventListener('scroll', onScroll, true)
  }, [])

  const editorOf = (id: string) => (h: EditorHandle | null) => {
    if (h) editors.current.set(id, h)
    else editors.current.delete(id)
  }
  const annex = leftOut(findings)

  const sideOf = (x: Part) =>
    x.kind === 'finding' ? (
      <FindingPhrases key={x.id} p={p} f={x.finding} edit={edit} go={go} place={(ids) => editors.current.get(x.id)?.insertPhrases(ids)} />
    ) : (
      <Facts p={p} put={(key) => editors.current.get(x.id)?.insertFact(key)} />
    )
  /** In a narrow window what goes at the side opens under its own part: below everything it would not be clear whose it is. */
  const narrow = useNarrow()
  const [opened, setOpened] = useState<string>()
  const under = (x: Part) =>
    narrow && (
      <div className="part-side">
        <button className="lk-btn strong" aria-expanded={opened === x.id} onClick={() => setOpened(opened === x.id ? undefined : x.id)}>
          {x.kind === 'finding' ? tr('Phrases of this finding', 'Frases de este hallazgo') : tr('Figures from your project', 'Datos de tu proyecto')} <ChevronDown size={15} />
        </button>
        {opened === x.id && <div className="part-side-box">{sideOf(x)}</div>}
      </div>
    )

  return (
    <Frame
      className="desk"
      left={<Outline p={p} parts={parts} number={number} activeId={active.id} edit={edit} onOpen={open} />}
      leftLabel={tr('Your chapter', 'Tu capítulo')}
      right={narrow ? undefined : sideOf(active)}
    >
      <div className="paper" ref={paper}>
        <FormatBar editor={() => editors.current.get(active.id)} />
        {parts.map((x) => (
          <section key={x.id} data-part={x.id}>
            {x.kind === 'finding' ? (
              <>
                <div className="part-head">
                  <span className="part-n">{number.get(x.id)}.</span>
                  <EditableTitle value={x.finding.claim} label={tr('Finding', 'Hallazgo')} className="h-part" onSave={(claim) => edit.run(cmdUpdateFinding(p, x.id, { claim }))} />
                </div>
                <TextEditor
                  ref={editorOf(x.id)}
                  p={p}
                  text={x.finding.explanation}
                  placed={x.finding.placed}
                  label={x.finding.claim}
                  placeholder={tr('Explain this finding in your words. The phrases are added from the side.', 'Explica este hallazgo con tus palabras. Las frases se ponen desde el lado.')}
                  onFocus={() => setActive(x.id)}
                  onChange={(explanation, placed) => edit.run(cmdUpdateFinding(p, x.id, { explanation, placed }))}
                />
                {under(x)}
              </>
            ) : (
              <>
                <div className="part-head">
                  <EditableTitle value={titleOf(x)} label={tr('Title of this part', 'Título de esta parte')} className="h-part" onSave={(title) => edit.run(cmdWriteSection(p, ctx, x.id, { title, text: textOf(p, x) }))} />
                  {x.kind === 'section' && (
                    <MoreMenu label={tr('Options for this part', 'Opciones de esta parte')} items={[{ label: tr('Delete this part', 'Borrar esta parte'), icon: Trash2, danger: true, onSelect: () => edit.run(cmdDeleteStudyNote(p, x.id)) }]} />
                  )}
                </div>
                <TextEditor
                  ref={editorOf(x.id)}
                  p={p}
                  text={textOf(p, x)}
                  label={titleOf(x)}
                  placeholder={x.kind === 'method' ? tr('How many people you interviewed, how you read and what you changed along the way.', 'A cuántas personas entrevistaste, cómo leíste y qué cambiaste en el camino.') : tr('Write here.', 'Escribe aquí.')}
                  onFocus={() => setActive(x.id)}
                  onChange={(text) => edit.run(cmdWriteSection(p, ctx, x.id, { text }))}
                />
                {under(x)}
              </>
            )}
          </section>
        ))}
        {findings.length === 0 && (
          <p className="quiet">
            {tr('The findings you write appear here, one after the other.', 'Aquí aparecen, uno tras otro, los hallazgos que escribas.')}{' '}
            <button className="lk-btn strong" onClick={() => go({ tab: 'hallazgos', create: true })}>
              {tr('Write the first one', 'Escribir el primero')}
            </button>
          </p>
        )}
        {annex.length > 0 && (
          <div className="annex">
            <h2>{annexTitle()}</h2>
            {annex.map((x) => (
              <div key={`${x.finding.id}-${x.q}`}>
                <p>{said(p, x.q)}</p>
                <small>
                  {citation(p, x.q)} · {x.reason}
                </small>
              </div>
            ))}
          </div>
        )}
      </div>
    </Frame>
  )
}

const NARROW = '(max-width: 1020px)'
function useNarrow(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const m = window.matchMedia(NARROW)
      m.addEventListener('change', changed)
      return () => m.removeEventListener('change', changed)
    },
    () => window.matchMedia(NARROW).matches,
  )
}

const textOf = (p: Project, x: Exclude<Part, { kind: 'finding' }>) => (x.kind === 'method' ? methodText(p, x) : x.note.text)

/** Parts in order. They are dragged by the handle or, with the keyboard or a finger, moved with its two buttons. */
function Outline({ p, parts, number, activeId, edit, onOpen }: { p: Project; parts: Part[]; number: Map<string, number>; activeId: string; edit: Edit; onOpen: (id: string) => void }) {
  const ctx = { userId: edit.userId }
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const [moving, setMoving] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const ids = parts.map((x) => x.id)

  /** Takes a part to that position of the list as it is now. */
  const moveTo = (id: string, to: number) => {
    const from = ids.indexOf(id)
    const rest = ids.filter((x) => x !== id)
    rest.splice(to > from ? to - 1 : to, 0, id)
    if (rest.join() !== ids.join()) edit.run(cmdSetOrder(p, ctx, rest))
  }
  const onOver = (e: DragEvent<HTMLLIElement>, i: number) => {
    if (!dragging) return
    e.preventDefault()
    const b = e.currentTarget.getBoundingClientRect()
    setOver(e.clientY > b.top + b.height / 2 ? i + 1 : i)
  }
  const stop = () => {
    setDragging(null)
    setOver(null)
  }
  return (
    <>
      <h4>{tr('Your chapter', 'Tu capítulo')}</h4>
      <ol className="outline">
        {parts.map((x, i) => (
          <li
            key={x.id}
            className={`${dragging === x.id ? 'dragging' : ''}${over === i && dragging ? ' drop-before' : ''}${over === parts.length && i === parts.length - 1 && dragging ? ' drop-after' : ''}`}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', titleOf(x))
              setDragging(x.id)
            }}
            onDragOver={(e) => onOver(e, i)}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging && over !== null) moveTo(dragging, over)
              stop()
            }}
            onDragEnd={stop}
          >
            <div className={`outline-row${x.id === activeId ? ' on' : ''}`}>
              <button
                className="handle"
                aria-label={tr(`Move “${titleOf(x)}”`, `Mover «${titleOf(x)}»`)}
                title={tr('Drag to reorder, or click to move with buttons', 'Arrastra para ordenar, o toca para mover con botones')}
                aria-expanded={moving === x.id}
                onClick={() => setMoving(moving === x.id ? null : x.id)}
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
                  e.preventDefault()
                  moveTo(x.id, e.key === 'ArrowUp' ? Math.max(0, i - 1) : Math.min(ids.length, i + 2))
                }}
              >
                ⋮⋮
              </button>
              <button data-leads className="outline-open" aria-current={x.id === activeId || undefined} onClick={() => onOpen(x.id)}>
                {x.kind === 'finding' && `${number.get(x.id)}. `}
                {titleOf(x)}
                {x.kind === 'finding' && statusOf(x.finding) !== 'done' && <small>{statusText(x.finding)}</small>}
              </button>
            </div>
            {moving === x.id && (
              <div className="links move-links">
                <button className="lk-btn" disabled={i === 0} onClick={() => moveTo(x.id, i - 1)}>
                  {tr('Move up', 'Subir')}
                </button>
                <button className="lk-btn" disabled={i === parts.length - 1} onClick={() => moveTo(x.id, i + 2)}>
                  {tr('Move down', 'Bajar')}
                </button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {adding ? (
        <AskLine
          label={tr('Title of the part', 'Título de la parte')}
          placeholder={tr('For example: Conclusions', 'Por ejemplo: Conclusiones')}
          cta={tr('Add', 'Agregar')}
          onDone={(t) => {
            const cmd = cmdAddSection(ctx, t)
            if (cmd) edit.run(cmd)
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button className="lk-btn strong" onClick={() => setAdding(true)}>
          {tr('+ Add a part', '+ Agregar una parte')}
        </button>
      )}
    </>
  )
}

const Dotted = () => (
  <p className="tip">
    {tr(
      <>
        <span className="fact">With dots</span>, what Qualithread put there from your project. The rest was written by you.
      </>,
      <>
        <span className="fact">Con puntos</span>, lo que puso Qualithread desde tu proyecto. Lo demás lo escribiste tú.
      </>,
    )}
  </p>
)

/** The phrases of a finding, by person, and whether they are already in the text. */
function FindingPhrases({ p, f, edit, go, place }: { p: Project; f: Finding; edit: Edit; go: Go; place: (ids: string[]) => void }) {
  const [asking, setAsking] = useState(false)
  const people = peopleOf(p)
  const all = [...f.support, ...f.against]
  const inText = new Set(f.placed.map((x) => x.q))
  const sources = [...new Set(all.map((id) => p.selections[id].sourceId))]
  const pending = pendingAgainst(f)
  const first = pending[0]
  const of = (sid: string, ids: string[]) => ids.filter((id) => p.selections[id].sourceId === sid)

  /** “one of Ana's and Daniela's”: it is only “hers” if she has no other phrase in this finding. */
  const whose = listNames(
    sources.flatMap((sid) => {
      const n = of(sid, pending).length
      const name = people.get(sid) ?? ''
      if (!n) return []
      const only = of(sid, all).length === n
      return [n > 1 ? tr(`${n} from ${name}`, `${n} de ${name}`) : only ? tr(`the one from ${name}`, `la de ${name}`) : tr(`one from ${name}`, `una de ${name}`)]
    }),
  )
  let warning: ReactNode = null
  if (pending.length) {
    warning = (
      <div className="tip warm">
        {pending.length === 1
          ? tr(`1 phrase that does not fit is still out of the text: ${whose}.`, `1 frase que no calza sigue fuera del texto: ${whose}.`)
          : tr(`${pending.length} phrases that do not fit are still out of the text: ${whose}.`, `${pending.length} frases que no calzan siguen fuera del texto: ${whose}.`)}
        {asking ? (
          <div className="why-not">
            <p className="phrase-copy">{said(p, first)}</p>
            <AskLine
              key={first}
              label={tr('Why does it not go in the text?', '¿Por qué no va en el texto?')}
              placeholder={tr('For example: it speaks of another school.', 'Por ejemplo: habla de otro colegio.')}
              cta={tr('Write it down', 'Anotar')}
              onDone={(why) => {
                edit.run(cmdUpdateFinding(p, f.id, { reasons: { ...f.reasons, [first]: why } }))
                if (pending.length === 1) setAsking(false)
              }}
              onCancel={() => setAsking(false)}
            />
          </div>
        ) : (
          <div className="links">
            <button className="lk-btn" onClick={() => place(pending)}>
              {pending.length === 1 ? tr('Put it in', 'Ponerla') : tr('Put them in', 'Ponerlas')}
            </button>
            <button className="lk-btn" onClick={() => setAsking(true)}>
              {pending.length === 1 ? tr('Write down why it is left out', 'Anotar por qué no va') : tr('Write down why they are left out', 'Anotar por qué no van')}
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <h4>{tr('Phrases of this finding', 'Frases de este hallazgo')}</h4>
      {all.length === 0 && (
        <p className="quiet">
          {tr('It has none yet.', 'Todavía no tiene.')}{' '}
          <button className="lk-btn strong" onClick={() => go({ tab: 'hallazgos', findingId: f.id })}>
            {tr('Add them', 'Agregarlas')}
          </button>
        </p>
      )}
      <ul className="who">
        {sources.map((sid) => {
          const ids = of(sid, all)
          const out = ids.filter((id) => !inText.has(id))
          const name = people.get(sid)
          return (
            <li key={sid}>
              <div title={out.map((id) => said(p, id)).join('\n')}>
                <span>{ids.length > 1 ? tr(`${name}, ${ids.length} phrases`, `${name}, ${ids.length} frases`) : name}</span>
                {out.length === 0 ? (
                  <span className="stand none">{tr('In the text', 'En el texto')}</span>
                ) : (
                  <button className="lk-btn strong" aria-label={tr(`Put in the text: ${name}`, `Poner en el texto: ${name}`)} onClick={() => place(out)}>
                    {ids.length === 1 ? tr('Put in', 'Poner') : out.length < ids.length ? tr('Put in the rest', 'Poner el resto') : tr('Put in all', 'Poner todas')}
                  </button>
                )}
              </div>
              {ids.length > 1 && out.length > 0 && (
                <ul className="each">
                  {ids.map((id) => (
                    <li key={id}>
                      <span className="clip-2" title={said(p, id)}>
                        {said(p, id)}
                      </span>
                      {inText.has(id) ? (
                        <span className="stand none">{tr('In the text', 'En el texto')}</span>
                      ) : (
                        <button className="lk-btn strong" aria-label={tr(`Put in the text: ${said(p, id)}`, `Poner en el texto: ${said(p, id)}`)} onClick={() => place([id])}>
                          {tr('Put in', 'Poner')}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
      {warning}
      <Dotted />
    </>
  )
}

const FACTS = ['question', 'first-question', 'belief', 'interviews', 'others', 'phrases', 'labels', 'findings', 'against']

/** Figures of the project, to put in the text: they stay up to date by themselves. */
function Facts({ p, put }: { p: Project; put: (key: string) => void }) {
  const known = FACTS.flatMap((key) => {
    const text = factText(p, key)
    return text ? [{ key, text }] : []
  })
  return (
    <>
      <h4>{tr('From your project', 'De tu proyecto')}</h4>
      <ul className="who">
        {known.map(({ key, text }) => (
          <li key={key}>
            <div>
              <span>
                {FACT_LABEL[key]}
                <small className="clip" title={text}>
                  {text}
                </small>
              </span>
              <button className="lk-btn strong" aria-label={tr(`Put in the text: ${FACT_LABEL[key]}`, `Poner en el texto: ${FACT_LABEL[key]}`)} onClick={() => put(key)}>
                {tr('Put in', 'Poner')}
              </button>
            </div>
          </li>
        ))}
      </ul>
      <Dotted />
    </>
  )
}
