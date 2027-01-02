// Question: what the study wants to find out, what was believed before reading, and the smaller questions with the
// findings that answer each one.

import { Trash2, PencilLine } from 'lucide-react'
import { useState } from 'react'
import { quoted } from '../../analysis/chapter.ts'
import type { Project } from '../../qdpx/model.ts'
import { beliefOf, cmdAddSubquestion, cmdDeleteStudyNote, cmdRenameStudyNote, cmdSetBelief, cmdSetQuestion, findingsOf, questionOf, studyOf, subquestionsOf, type Finding } from '../../store/study.ts'
import { MoreMenu } from '../document/MoreMenu.tsx'
import type { Edit } from '../edit.tsx'
import { tr } from '../../i18n.ts'
import type { Go } from '../nav.ts'
import { AskLine, day, Frame, GrowingText, Material, statusText } from './parts.tsx'

export function QuestionView({ p, go, edit }: { p: Project; go: Go; edit: Edit }) {
  const ctx = { userId: edit.userId }
  const question = questionOf(p)
  const belief = beliefOf(p)
  const versions = studyOf(p)?.data.versions ?? []
  const findings = findingsOf(p)
  const loose = findings.filter((f) => !f.questionId)
  const [changing, setChanging] = useState(false)
  const [believing, setBelieving] = useState(false)
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState<string>()

  const right = (
    <>
      <h4>{tr('How your question has changed', 'Cómo ha cambiado tu pregunta')}</h4>
      {versions.length === 0 && <p className="quiet">{tr('Each version stays here, with its date.', 'Aquí queda cada versión, con su fecha.')}</p>}
      <ol className="versions">
        {versions.map((v, i) => (
          <li key={`${v.at}-${i}`}>
            <p>{quoted(v.text)}</p>
            <small>
              {i === 0 ? tr(`The first one, from ${day(v.at)}`, `La primera, del ${day(v.at)}`) : tr(`Since ${day(v.at)}.`, `Desde el ${day(v.at)}.`)}
              {v.why && ` ${tr(`Why you changed it: “${v.why}”.`, `Por qué la cambiaste: «${v.why}».`)}`}
            </small>
          </li>
        ))}
      </ol>
    </>
  )

  const line = (f: Finding) => (
    <button key={f.id} className="finding-line" onClick={() => go({ tab: 'hallazgos', findingId: f.id })}>
      {f.claim} <small>{statusText(f)}</small>
    </button>
  )

  return (
    <Frame left={<Material p={p} go={go} />} leftLabel={tr('Interviews and files', 'Entrevistas y archivos')} right={right}>
      <div className="row-head">
        <h4>{tr('Your question', 'Tu pregunta')}</h4>
        {question && !changing && (
          <button className="lk-btn" onClick={() => setChanging(true)}>
            {tr('Change', 'Cambiar')}
          </button>
        )}
      </div>
      {question && !changing && <h1>{question}</h1>}
      {(!question || changing) && (
        <QuestionForm
          key={question}
          question={question}
          onDone={(text, why) => {
            edit.run(cmdSetQuestion(p, ctx, text, why))
            setChanging(false)
          }}
          onCancel={question ? () => setChanging(false) : undefined}
        />
      )}

      <section>
        <h2>{tr('What I believe before reading', 'Lo que creo antes de leer')}</h2>
        {belief ? (
          <div className="box">
            <div className="box-row">
              <p className="pre">{belief.text}</p>
              <small>{tr(`${day(belief.at)}. It stays as it is, to compare it at the end with what you found.`, `${day(belief.at)}. Queda fijo, para compararlo al final con lo que encontraste.`)}</small>
            </div>
          </div>
        ) : believing ? (
          <div className="box">
            <div className="box-row">
              <AskLine
                label={tr('It stays with today’s date and cannot be changed afterwards.', 'Queda con la fecha de hoy y después no se cambia.')}
                placeholder={tr('For example: I think they leave because of the pay.', 'Por ejemplo: creo que se van por la plata.')}
                cta={tr('Write it down', 'Dejarlo anotado')}
                onDone={(t) => {
                  edit.run(cmdSetBelief(p, ctx, t))
                  setBelieving(false)
                }}
                onCancel={() => setBelieving(false)}
              />
            </div>
          </div>
        ) : (
          <div className="box">
            <div className="box-row quiet">
              {tr('Not written down.', 'Sin anotar.')}{' '}
              <button className="lk-btn strong" onClick={() => setBelieving(true)}>
                {tr('Write it down', 'Anotarlo')}
              </button>
            </div>
          </div>
        )}
      </section>

      <section>
        <div className="row-head">
          <h2>{tr('Smaller questions', 'Preguntas más chicas')}</h2>
          {!adding && (
            <button className="lk-btn" onClick={() => setAdding(true)}>
              {tr('+ Add', '+ Agregar')}
            </button>
          )}
        </div>
        <div className="box">
          {subquestionsOf(p).map(({ note }) => {
            const own = findings.filter((f) => f.questionId === note.id)
            return (
              <div key={note.id} className="box-row">
                {renaming === note.id ? (
                  <AskLine
                    label={tr('Smaller question', 'Pregunta más chica')}
                    initial={note.name}
                    cta={tr('Save', 'Guardar')}
                    onDone={(t) => {
                      edit.run(cmdRenameStudyNote(p, note.id, t))
                      setRenaming(undefined)
                    }}
                    onCancel={() => setRenaming(undefined)}
                  />
                ) : (
                  <div className="with-menu">
                    <p>{note.name}</p>
                    <MoreMenu
                      label={tr(`Options for “${note.name}”`, `Opciones de «${note.name}»`)}
                      items={[
                        { label: tr('Change the text', 'Cambiar el texto'), icon: PencilLine, onSelect: () => setRenaming(note.id) },
                        { label: tr('Delete the question', 'Borrar la pregunta'), hint: own.length ? tr('Its findings stay', 'Sus hallazgos se quedan') : undefined, icon: Trash2, danger: true, onSelect: () => edit.run(cmdDeleteStudyNote(p, note.id)) },
                      ]}
                    />
                  </div>
                )}
                {own.map(line)}
                <p className="quiet finding-none">
                  {own.length === 0 && <>{tr('No findings yet.', 'Todavía sin hallazgos.')} </>}
                  <button className="lk-btn strong" onClick={() => go({ tab: 'hallazgos', create: note.id })}>
                    {own.length ? tr('Write another', 'Escribir otro') : tr('Write one', 'Escribir uno')}
                  </button>
                </p>
              </div>
            )
          })}
          {loose.length > 0 && (
            <div className="box-row">
              <p className="quiet">{tr('Findings with no smaller question', 'Hallazgos sin pregunta más chica')}</p>
              {loose.map(line)}
            </div>
          )}
          {adding && (
            <div className="box-row">
              <AskLine
                label={tr('What do you need to know to answer the big one?', '¿Qué necesitas saber para responder la grande?')}
                cta={tr('Add', 'Agregar')}
                onDone={(t) => {
                  edit.run(cmdAddSubquestion(ctx, t))
                  setAdding(false)
                }}
                onCancel={() => setAdding(false)}
              />
            </div>
          )}
          {!adding && subquestionsOf(p).length === 0 && loose.length === 0 && (
            <div className="box-row quiet">{tr('They help to split the big one. You can add them later, while you read.', 'Sirven para dividir la grande. Puedes agregarlas después, mientras lees.')}</div>
          )}
        </div>
      </section>
    </Frame>
  )
}

function QuestionForm({ question, onDone, onCancel }: { question: string; onDone: (text: string, why: string) => void; onCancel?: () => void }) {
  const [text, setText] = useState(question)
  const [why, setWhy] = useState('')
  const ok = !!text.trim() && text.trim() !== question
  const done = () => ok && onDone(text, why)
  return (
    <form
      className="question-form"
      onSubmit={(e) => {
        e.preventDefault()
        done()
      }}
    >
      <GrowingText className="field big" label={tr('Your question', 'Tu pregunta')} placeholder={tr('What do you want to find out?', '¿Qué quieres averiguar?')} value={text} onChange={setText} onEnter={done} onEscape={onCancel} autoFocus={!!question} />
      {question && (
        <label>
          <span>{tr('Why are you changing it? (optional)', '¿Por qué la cambias? (opcional)')}</span>
          <GrowingText value={why} onChange={setWhy} onEnter={done} onEscape={onCancel} placeholder={tr('For example: it was too broad.', 'Por ejemplo: era muy amplia.')} />
        </label>
      )}
      <div className="ask-buttons">
        <button type="submit" className="primary small" disabled={!ok}>
          {tr('Save', 'Guardar')}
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
