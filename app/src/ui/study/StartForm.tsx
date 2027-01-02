// A new project starts with what the person wants to find out; the interviews can come now or later.

import { X } from 'lucide-react'
import { useState } from 'react'
import { ACCEPTED_ALL } from '../../qdpx/documents.ts'
import { tr } from '../../i18n.ts'
import { GrowingText } from './parts.tsx'

export interface Start {
  question: string
  belief: string
}

export function StartForm({
  files,
  onFiles,
  disabled,
  dragging,
  onDone,
  onDemo,
  onBring,
  onCancel,
}: {
  files: File[]
  /** the chosen files as they are now; a project file among them is opened instead */
  onFiles: (files: File[]) => void
  disabled: boolean
  dragging: boolean
  onDone: (start: Start) => void
  onDemo: () => void
  /** shows how to bring a project from another program */
  onBring: () => void
  onCancel?: () => void
}) {
  const [question, setQuestion] = useState('')
  const [belief, setBelief] = useState('')
  const [missing, setMissing] = useState(false)
  const done = () => {
    if (!question.trim() && !files.length) setMissing(true)
    else onDone({ question, belief })
  }
  return (
    <form
      className="start-form"
      onSubmit={(e) => {
        e.preventDefault()
        done()
      }}
    >
      <h1>{tr('What do you want to find out?', '¿Qué quieres averiguar?')}</h1>
      <p className="quiet">{tr('Write it as it comes. You can change it later.', 'Escríbelo como te salga. Después lo puedes cambiar.')}</p>
      <GrowingText
        autoFocus
        className="field big"
        label={tr('What do you want to find out?', '¿Qué quieres averiguar?')}
        placeholder={tr('For example: why do people drop out of therapy?', 'Por ejemplo: ¿por qué la gente deja la terapia?')}
        value={question}
        onChange={(v) => {
          setQuestion(v)
          setMissing(false)
        }}
        onEnter={done}
      />
      {missing && (
        <p className="form-hint" role="alert">
          {tr('Write your question or choose your interviews to continue.', 'Escribe tu pregunta o elige tus entrevistas para continuar.')}
        </p>
      )}

      <section>
        <h2>
          {tr('What I believe before reading', 'Lo que creo antes de leer')} <span>{tr('(optional)', '(opcional)')}</span>
        </h2>
        <GrowingText label={tr('What I believe before reading', 'Lo que creo antes de leer')} placeholder={tr('For example: I think they drop out because of the price.', 'Por ejemplo: creo que la dejan por el precio.')} value={belief} onChange={setBelief} />
        <small>{tr('It stays as it is, with today’s date, to compare it at the end.', 'Queda fijo con la fecha de hoy, para compararlo al final.')}</small>
      </section>

      <section>
        <h2>
          {tr('Your interviews', 'Tus entrevistas')} <span>{tr('(now or later)', '(ahora o después)')}</span>
        </h2>
        <div className={`drop${dragging ? ' on' : ''}`}>
          <label className={`ghost file${disabled ? ' disabled' : ''}`}>
            {files.length ? tr('Choose more', 'Elegir más') : tr('Choose files', 'Elegir archivos')}
            <input
              type="file"
              multiple
              accept={`${ACCEPTED_ALL},.qdpx,.qde`}
              disabled={disabled}
              onChange={(e) => {
                const added = [...(e.target.files ?? [])]
                e.target.value = ''
                onFiles([...files, ...added])
              }}
            />
          </label>
          {files.length ? (
            <ul className="drop-files">
              {files.map((f, i) => (
                <li key={`${f.name}-${i}`}>
                  <span>{f.name}</span>
                  <button type="button" className="icon-btn" aria-label={tr(`Take out ${f.name}`, `Sacar ${f.name}`)} onClick={() => onFiles(files.filter((_, k) => k !== i))}>
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="drop-hint">{tr('or drag them here', 'o arrástralos aquí')}</p>
          )}
          <small>{tr('Word, text, PDF, photos, audio or video. They stay on this computer.', 'Word, texto, PDF, fotos, audio o video. Se quedan en este computador.')}</small>
        </div>
      </section>

      <div className="start-actions">
        <button type="submit" className="primary" disabled={disabled}>
          {tr('Continue', 'Continuar')}
        </button>
        {onCancel && (
          <button type="button" className="ghost" onClick={onCancel}>
            {tr('Cancel', 'Cancelar')}
          </button>
        )}
        <button type="button" className="lk-btn strong" disabled={disabled} onClick={onDemo}>
          {tr('Look at an example', 'Mirar un ejemplo')}
        </button>
        <button type="button" className="lk-btn strong" disabled={disabled} onClick={onBring}>
          {tr('Bring a project from ATLAS.ti, NVivo or MAXQDA', 'Traer un proyecto de ATLAS.ti, NVivo o MAXQDA')}
        </button>
      </div>
    </form>
  )
}
