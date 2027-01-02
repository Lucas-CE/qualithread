// Findings: what the person claims, the phrases that support it and the ones that do not fit, and how they explain it.

import { ArrowLeftRight, LogOut, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { phraseText, quoted, whoSays, type Stand } from '../../analysis/chapter.ts'
import { onePerPassage } from '../../analysis/passages.ts'
import { fold } from '../../analysis/query.ts'
import type { Project } from '../../qdpx/model.ts'
import { cmdCreateFinding, cmdDeleteStudyNote, cmdSetStance, cmdUpdateFinding, docLabel, findingOf, findingsOf, questionOf, statusOf, subquestionsOf, type Finding, type Stance } from '../../store/study.ts'
import { MoreMenu } from '../document/MoreMenu.tsx'
import type { Edit } from '../edit.tsx'
import { codeColor, codesOf } from '../helpers.ts'
import type { Go } from '../nav.ts'
import { tr } from '../../i18n.ts'
import { AskLine, CloseButton, day, EditableTitle, Frame, PhraseBody, statusText, useFocusBack } from './parts.tsx'
import { TextEditor } from './TextEditor.tsx'

const STAND: Record<Stand, string> = {
  support: tr('Supports it', 'Lo sostiene'),
  against: tr('Does not fit', 'No calza'),
  both: tr('Both', 'Las dos cosas'),
  none: tr('No phrases', 'Sin frases'),
}
const WHO_KEY = 'hide-who-says-what'

export function FindingsView({ p, go, edit, findingId, create }: { p: Project; go: Go; edit: Edit; findingId?: string; create?: string | true }) {
  const findings = findingsOf(p)
  const creating = !!create || !findings.length
  const f = creating ? undefined : (findingOf(p, findingId) ?? findings[0])
  const question = questionOf(p)

  const left = (
    <>
      <h4>{tr('Your question', 'Tu pregunta')}</h4>
      <button className={question ? 'question-link' : 'lk-btn strong'} onClick={() => go({ tab: 'pregunta' })}>
        {question || tr('Write it', 'Escribirla')}
      </button>
      <hr className="sep" />
      <h4>{tr('Findings', 'Hallazgos')}</h4>
      {findings.length > 0 ? (
        <ul className="finding-rows">
          {findings.map((x) => (
            <li key={x.id}>
              <button data-leads className={`finding-row${x.id === f?.id ? ' on' : ''}`} aria-current={x.id === f?.id || undefined} onClick={() => go({ tab: 'hallazgos', findingId: x.id })}>
                {x.claim}
                <small>{statusText(x)}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">{tr('None yet.', 'Todavía ninguno.')}</p>
      )}
      <button data-leads className="lk-btn strong" onClick={() => go({ tab: 'hallazgos', create: true })}>
        {tr('+ New finding', '+ Nuevo hallazgo')}
      </button>
    </>
  )
  return (
    <Frame left={left} leftLabel={tr('Findings', 'Hallazgos')} right={f ? <WhoSays key={f.id} p={p} f={f} go={go} /> : undefined}>
      {f ? (
        <FindingBody key={f.id} p={p} f={f} go={go} edit={edit} />
      ) : (
        <NewFinding key={String(create)} p={p} questionId={typeof create === 'string' ? create : undefined} go={go} edit={edit} onCancel={findings.length ? () => go({ tab: 'hallazgos' }) : undefined} />
      )}
    </Frame>
  )
}

function NewFinding({ p, questionId, go, edit, onCancel }: { p: Project; questionId?: string; go: Go; edit: Edit; onCancel?: () => void }) {
  const [answers, setAnswers] = useState(questionId)
  const questions = subquestionsOf(p)
  return (
    <div className="new-finding">
      <h1>{tr('What did you find?', '¿Qué encontraste?')}</h1>
      <p className="quiet">
        {tr('Write one thing, the way you would tell it. Afterwards you add the phrases that support it and the ones that do not fit.', 'Escribe una sola cosa, como la contarías. Después le agregas las frases que lo sostienen y las que no calzan.')}
      </p>
      {questions.length > 0 && (
        <p>
          <AnswersTo p={p} value={answers} onChange={setAnswers} />
        </p>
      )}
      <AskLine
        label=""
        placeholder={tr('For example: what wears them out is the paperwork, not teaching.', 'Por ejemplo: lo que más cansa es el papeleo, no enseñar.')}
        cta={tr('Create the finding', 'Crear el hallazgo')}
        onDone={(claim) => {
          const cmd = cmdCreateFinding({ userId: edit.userId }, claim, { questionId: answers })
          if (!cmd) return
          edit.run(cmd)
          go({ tab: 'hallazgos', findingId: cmd.noteId })
        }}
        onCancel={onCancel}
      />
    </div>
  )
}

function AnswersTo({ p, value, onChange }: { p: Project; value?: string; onChange: (id?: string) => void }) {
  return (
    <label className="answers-to">
      <span>{tr('It answers', 'Responde a')}</span>
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">{tr('no smaller question', 'ninguna pregunta más chica')}</option>
        {subquestionsOf(p).map(({ note }) => (
          <option key={note.id} value={note.id}>
            {note.name}
          </option>
        ))}
      </select>
    </label>
  )
}

function FindingBody({ p, f, go, edit }: { p: Project; f: Finding; go: Go; edit: Edit }) {
  const update = (patch: Parameters<typeof cmdUpdateFinding>[2]) => edit.run(cmdUpdateFinding(p, f.id, patch))
  const [adding, setAdding] = useState<Stance | null>(null)
  const [deleting, setDeleting] = useState(false)
  const done = statusOf(f) === 'done'

  const list = (stance: Stance) => {
    const ids = stance === 'support' ? f.support : f.against
    const against = stance === 'against'
    return (
      <section>
        <div className="row-head">
          <h2 className={against ? 'warm' : ''}>{against ? tr('Do not fit', 'No calzan') : tr('Support it', 'Lo sostienen')}</h2>
          {adding !== stance && (
            <button className="lk-btn" onClick={() => setAdding(stance)}>
              {tr('+ Add phrase', '+ Agregar frase')}
            </button>
          )}
        </div>
        <div className={`box tight${against && ids.length ? ' warm' : ''}`}>
          {ids.map((id) => (
            <div key={id} className="box-row phrase-row">
              <button className="phrase-open" title={tr('Read it in its place', 'Leerla en su lugar')} onClick={() => go({ tab: 'documentos', sourceId: p.selections[id].sourceId, selectionId: id })}>
                <PhraseBody p={p} id={id} extra={f.reasons[id] && `${tr('Left out of the text:', 'Fuera del texto:')} ${f.reasons[id]}`} />
              </button>
              <MoreMenu
                label={tr('Options for this phrase', 'Opciones de esta frase')}
                items={[
                  { label: against ? tr('It does support it', 'Sí lo sostiene') : tr('It does not fit', 'No calza'), icon: ArrowLeftRight, onSelect: () => edit.run(cmdSetStance(p, f.id, [id], against ? 'support' : 'against')) },
                  { label: tr('Take it out of this finding', 'Sacarla de este hallazgo'), hint: tr('It stays marked in the interview', 'Sigue marcada en la entrevista'), icon: LogOut, onSelect: () => edit.run(cmdSetStance(p, f.id, [id], null)) },
                ]}
              />
            </div>
          ))}
          {ids.length === 0 && adding !== stance && (
            <p className="box-row quiet">{against ? tr('None so far. Does anyone say something different?', 'Ninguna por ahora. ¿Alguien dice algo distinto?') : tr('None yet. Add the phrases that made you think this.', 'Todavía ninguna. Agrega las frases que te hicieron pensar esto.')}</p>
          )}
          {adding === stance && (
            <div className="box-row">
              <PhrasePicker p={p} exclude={[...f.support, ...f.against]} onPick={(id) => edit.run(cmdSetStance(p, f.id, [id], stance))} onClose={() => setAdding(null)} onSearch={(q) => go({ tab: 'buscar', q })} />
            </div>
          )}
        </div>
      </section>
    )
  }

  return (
    <>
      <div className="with-menu title-row">
        <EditableTitle value={f.claim} label={tr('What you found', 'Lo que encontraste')} className="h1" onSave={(claim) => update({ claim })} />
        <MoreMenu label={tr('Options for this finding', 'Opciones de este hallazgo')} items={[{ label: tr('Delete the finding', 'Borrar el hallazgo'), hint: tr('Its phrases stay marked', 'Sus frases siguen marcadas'), icon: Trash2, danger: true, onSelect: () => setDeleting(true) }]} />
      </div>
      {deleting && (
        <div className="confirm" role="alertdialog" aria-label={tr('Delete the finding', 'Borrar el hallazgo')}>
          <p>{tr('It is deleted with its explanation, also from Write. Its phrases stay marked.', 'Se borra con su explicación, también de Escribir. Sus frases siguen marcadas.')}</p>
          <div className="ask-buttons">
            <button
              className="danger small"
              onClick={() => {
                edit.run(cmdDeleteStudyNote(p, f.id))
                go({ tab: 'hallazgos', findingId: findingsOf(p).find((x) => x.id !== f.id)?.id })
              }}
            >
              {tr('Delete it', 'Borrarlo')}
            </button>
            <button className="ghost small" autoFocus onClick={() => setDeleting(false)}>
              {tr('Cancel', 'Cancelar')}
            </button>
          </div>
        </div>
      )}
      {list('support')}
      {list('against')}
      <section>
        <div className="row-head">
          <h2>{tr('How I explain it', 'Cómo lo explico')}</h2>
          <button className="lk-btn calm" onClick={() => go({ tab: 'escribir', part: f.id })}>
            {tr('This text goes to Write', 'Este texto pasa a Escribir')}
          </button>
        </div>
        <div className="box explain">
          <TextEditor
            p={p}
            text={f.explanation}
            placed={f.placed}
            label={tr('How I explain it', 'Cómo lo explico')}
            placeholder={f.against.length ? tr('In your words: what does it mean, and why do some phrases not fit?', 'Con tus palabras: ¿qué significa y por qué algunas frases no calzan?') : tr('In your words: what does it mean and why do you think it happens?', 'Con tus palabras: ¿qué significa y por qué crees que pasa?')}
            onChange={(explanation, placed) => update({ explanation, placed })}
          />
        </div>
      </section>
      <div className="finding-foot">
        {subquestionsOf(p).length > 0 && <AnswersTo p={p} value={f.questionId} onChange={(id) => update({ questionId: id ?? null })} />}
        {f.explanation.trim() && (
          <label className="reviewed">
            <input type="checkbox" checked={done} onChange={(e) => update({ reviewed: e.target.checked })} />
            <span>{tr('I have reviewed it', 'Ya lo revisé')}</span>
          </label>
        )}
      </div>
    </>
  )
}

/** Who supports the finding and who does not, and what it said before. */
function WhoSays({ p, f, go }: { p: Project; f: Finding; go: Go }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(WHO_KEY) === '1')
  const [past, setPast] = useState(false)
  const who = whoSays(p, f)
  const silent = who.filter((w) => w.stand === 'none')
  const before = f.versions.at(-2)
  const toggle = () => {
    localStorage.setItem(WHO_KEY, hidden ? '0' : '1')
    setHidden(!hidden)
  }
  return (
    <>
      <div className="row-head">
        <h4>{tr('Who says what', 'Quién dice qué')}</h4>
        <button className="lk-btn calm" aria-expanded={!hidden} onClick={toggle}>
          {hidden ? tr('Show', 'Mostrar') : tr('Hide', 'Ocultar')}
        </button>
      </div>
      {!hidden && (
        <>
          <ul className="who">
            {who.map((w) => (
              <li key={w.sourceId}>
                <button onClick={() => go({ tab: 'documentos', sourceId: w.sourceId })}>
                  <span>{w.name}</span>
                  <span className={`stand ${w.stand}`}>{STAND[w.stand]}</span>
                </button>
              </li>
            ))}
          </ul>
          {who.length === 0 && <p className="quiet">{tr('There are no interviews yet.', 'Todavía no hay entrevistas.')}</p>}
          {silent.length > 0 && silent.length < who.length && (
            <p className="tip">
              {silent.length === 1 ? tr('In 1 interview you have not marked anything about this.', 'En 1 entrevista no has marcado nada sobre esto.') : tr(`In ${silent.length} interviews you have not marked anything about this.`, `En ${silent.length} entrevistas no has marcado nada sobre esto.`)}
              <span className="read-them">
                {tr('Read', 'Leer')}{' '}
                {silent.slice(0, 8).map((w, i) => (
                  <span key={w.sourceId}>
                    {i > 0 && ', '}
                    <button className="lk-btn" onClick={() => go({ tab: 'documentos', sourceId: w.sourceId })}>
                      {w.name}
                    </button>
                  </span>
                ))}
                {silent.length > 8 && '…'}
              </span>
            </p>
          )}
        </>
      )}
      {before && (
        <div className="tip">
          {tr(`It used to say: ${quoted(before.text)}.`, `Antes decía: ${quoted(before.text)}.`)}
          {past ? (
            <ol className="versions past">
              {f.versions.map((v, i) => (
                <li key={i}>
                  <p>{quoted(v.text)}</p>
                  <small>{day(v.at)}</small>
                </li>
              ))}
            </ol>
          ) : (
            <button className="lk-btn" onClick={() => setPast(true)}>
              {tr('See how you got here', 'Ver cómo llegaste aquí')}
            </button>
          )}
        </div>
      )}
    </>
  )
}

const SHOWN = 30

/** Finds among the phrases already marked, by what they say, who says it or their labels; each click adds one. */
function PhrasePicker({ p, exclude, onPick, onClose, onSearch }: { p: Project; exclude: string[]; onPick: (id: string) => void; onClose: () => void; onSearch: (q: string) => void }) {
  useFocusBack()
  const [q, setQ] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const all = useMemo(() => {
    const one = onePerPassage(p)
    return p.sourceOrder.flatMap((sid) =>
      (one.sources[sid]?.selectionIds ?? []).flatMap((id) => {
        const s = one.selections[id]
        if (!s || s.anchor.kind === 'whole') return []
        const codes = codesOf(one, s)
        return [{ id, codes, hay: fold([phraseText(p, id), docLabel(p.sources[sid]), s.description ?? '', ...codes.map((c) => c.name)].join('\n')) }]
      }),
    )
  }, [p])
  const words = fold(q).split(/\s+/).filter(Boolean)
  const hits = all.filter((x) => !exclude.includes(x.id) && words.every((w) => x.hay.includes(w)))
  return (
    <div className="phrase-picker" onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), onClose())}>
      <div className="with-menu">
        <input ref={field} className="field slim" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('Find among your phrases: a word, a name or a label', 'Buscar entre tus frases: una palabra, un nombre o una etiqueta')} aria-label={tr('Find among your phrases', 'Buscar entre tus frases')} />
        <CloseButton label={tr('Done', 'Listo')} onClick={onClose} />
      </div>
      <ul>
        {hits.slice(0, SHOWN).map((x) => (
          <li key={x.id}>
            <button
              className="phrase-open"
              onClick={() => {
                onPick(x.id)
                // After the last one that matched, the rest are offered again.
                if (hits.length === 1) setQ('')
                field.current?.focus()
              }}
            >
              <PhraseBody p={p} id={x.id} />
              <small className="labs">
                {x.codes.map((c) => (
                  <span key={c.id} className="lab" style={{ ['--c' as string]: codeColor(c) }}>
                    {c.name}
                  </span>
                ))}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <p className="quiet">
        {all.length === 0
          ? tr('You have not marked any phrase yet. Mark them while you read.', 'Todavía no marcas ninguna frase. Se marcan mientras lees.')
          : hits.length > SHOWN
            ? tr(`${hits.length - SHOWN} more. Write something to narrow it down.`, `${hits.length - SHOWN} más. Escribe algo para acotar.`)
            : hits.length === 0 && tr('No marked phrase matches.', 'Ninguna frase marcada coincide.')}{' '}
        {q.trim() && (
          <button className="lk-btn" onClick={() => onSearch(q.trim())}>
            {tr('Search the whole interviews', 'Buscar en las entrevistas completas')}
          </button>
        )}
      </p>
    </div>
  )
}

