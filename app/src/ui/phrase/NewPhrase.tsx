// Panel for the passage just selected (or the region or segment just drawn): what it is about, what finding it goes
// in, or a note. Any of them leaves it marked.

import { useState } from 'react'
import type { Code, Project, Source } from '../../qdpx/model.ts'
import { makeCode } from '../../store/commands.ts'
import type { Stance } from '../../store/study.ts'
import { CodeSuggestions } from '../document/CodeSuggestions.tsx'
import type { Edit } from '../edit.tsx'
import { nextColor } from '../helpers.ts'
import { tr } from '../../i18n.ts'
import { AskLine } from '../study/parts.tsx'
import { FindingPicker, LabelPicker } from './pickers.tsx'

/** What the phrase is marked with. */
export interface Marking {
  codeIds?: string[]
  newCode?: Code
  /** the label came from the suggestions of the local AI: the history says so */
  suggested?: boolean
  finding?: { id: string; stance: Stance } | { claim: string }
  note?: string
}

/** A short passage can be its own label, in the words of the person interviewed. */
const MAX_OWN_WORDS = 60

export function NewPhrase({ p, source, edit, where, text, showText, onMark, onCancel }: { p: Project; source: Source; edit: Edit; where: string; text: string; /** the passage cannot be seen marked in the text */ showText: boolean; onMark: (m: Marking) => void; onCancel: () => void }) {
  const [step, setStep] = useState<'finding' | 'note' | null>(null)
  const clean = text.replace(/\s+/g, ' ').trim()
  const create = (name: string) => {
    const newCode = makeCode(name, undefined, nextColor(p))
    onMark({ codeIds: [newCode.id], newCode })
  }
  return (
    <div
      className="phrase-panel"
      // The cursor is in the panel, but what the person wants to copy is the passage.
      onCopy={(e) => {
        const field = e.target as HTMLInputElement
        if (clean && (field.selectionStart === undefined || field.selectionStart === field.selectionEnd)) {
          e.clipboardData.setData('text/plain', text)
          e.preventDefault()
        }
      }}
    >
      <div className="row-head">
        <h4>{tr(`New phrase · ${where}`, `Frase nueva · ${where}`)}</h4>
        <button className="lk-btn calm" onClick={onCancel}>
          {tr('Cancel ×', 'Cancelar ×')}
        </button>
      </div>
      <div className="phrase-card">
        {showText && clean && <p className="phrase-copy">{clean}</p>}
        <h5>{tr('What is it about?', '¿De qué habla?')}</h5>
        <LabelPicker p={p} source={source} recent={edit.recentCodeIds} focus onPick={(id) => onMark({ codeIds: [id] })} onCreate={create} onEscape={onCancel} />
        {clean.length >= 3 && <CodeSuggestions p={p} text={text} onPick={(id) => onMark({ codeIds: [id], suggested: true })} />}
        {clean.length > 2 && clean.length <= MAX_OWN_WORDS && (
          <button className="lk-btn" title={tr(`Creates the label “${clean}”`, `Crea la etiqueta «${clean}»`)} onClick={() => create(clean)}>
            {tr('Use their words as the label', 'Usar sus palabras como etiqueta')}
          </button>
        )}
        <hr className="sep" />
        {step === 'finding' ? (
          <FindingPicker p={p} onPick={(id, stance) => onMark({ finding: { id, stance } })} onCreate={(claim) => onMark({ finding: { claim } })} onCancel={() => setStep(null)} />
        ) : step === 'note' ? (
          <AskLine label={tr('Your note about this phrase', 'Tu nota sobre esta frase')} cta={tr('Save', 'Guardar')} onDone={(note) => onMark({ note })} onCancel={() => setStep(null)} />
        ) : (
          <div className="stack">
            <button className="lk-btn" onClick={() => setStep('finding')}>
              {tr('Use it in a finding', 'Usar en un hallazgo')}
            </button>
            <button className="lk-btn" onClick={() => setStep('note')}>
              {tr('Write a note', 'Escribir una nota')}
            </button>
            <button className="lk-btn calm" onClick={() => onMark({})}>
              {tr('Just mark it', 'Solo marcarla')}
            </button>
          </div>
        )}
      </div>
      <p className="tip">{tr('Any of these leaves it marked. The finding can wait.', 'Con cualquiera de estas queda marcada. El hallazgo puede esperar.')}</p>
    </div>
  )
}
