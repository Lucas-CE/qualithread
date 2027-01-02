// Panel of the phrase chosen in a document: its labels, the findings it is used in and the person's note.

import { Link2, NotebookPen, X } from 'lucide-react'
import { useState } from 'react'
import { authorsOf, quoteText } from '../../analysis/query.ts'
import type { Project, Selection, Source } from '../../qdpx/model.ts'
import { cmdAddCoding, cmdCreateMemo, cmdDeleteQuotation, cmdRemoveCoding, cmdUpdateQuotation, combine, makeCode } from '../../store/commands.ts'
import { cmdCreateFinding, cmdSetStance, findingsOf, type Stance } from '../../store/study.ts'
import { MoreMenu } from '../document/MoreMenu.tsx'
import { quoteRef, quoteWhere } from '../document/quoteId.ts'
import { QuoteLinkList, QuoteLinkPicker } from '../document/QuoteLinks.tsx'
import { DraftTextarea, type Edit } from '../edit.tsx'
import { codeColor, codesOf, nextColor } from '../helpers.ts'
import { MemoChips } from '../MemoChips.tsx'
import type { Go } from '../nav.ts'
import { tr } from '../../i18n.ts'
import { CloseButton, listNames } from '../study/parts.tsx'
import { FindingPicker, LabelPicker, StanceButtons } from './pickers.tsx'

/** `group`: the quotes with that same passage (other programs save one per code); they are shown as one phrase. */
export function PhrasePanel({ p, source, group: g, num, showText, go, edit, onClose }: { p: Project; source: Source; group: Selection[]; num?: { doc: number; quote: number }; showText: boolean; go: Go; edit: Edit; onClose: () => void }) {
  const [labeling, setLabeling] = useState(false)
  const [using, setUsing] = useState(false)
  const [linking, setLinking] = useState(false)
  const [asking, setAsking] = useState(false)
  const head = g[0]
  const ids = g.map((s) => s.id)
  const ctx = { userId: edit.userId }
  const isWhole = head.anchor.kind === 'whole'
  const codes = [...new Map(g.flatMap((s) => codesOf(p, s)).map((c) => [c.id, c])).values()]
  const used = findingsOf(p).filter((f) => ids.some((id) => f.support.includes(id) || f.against.includes(id)))
  const authors = Object.keys(p.users).length > 1 ? [...new Set(g.flatMap((s) => authorsOf(p, s)))].map((id) => p.users[id]?.name).filter((n): n is string => !!n) : []

  const addLabel = (codeId: string, created?: ReturnType<typeof makeCode>) => {
    edit.run(cmdAddCoding(p, ctx, head.id, codeId, created))
    edit.touchCode(codeId)
    setLabeling(false)
  }
  const removeLabel = (codeId: string) =>
    edit.run(
      combine(
        tr(`Remove ${p.codes[codeId]?.name ?? 'label'}`, `Quitar ${p.codes[codeId]?.name ?? 'etiqueta'}`),
        g.flatMap((s) => s.codingIds.filter((cid) => p.codings[cid]?.codeId === codeId).map((cid) => cmdRemoveCoding(p, cid))),
      ),
    )
  /** In a finding the phrase goes once, however many quotes it arrived as. */
  const setStance = (findingId: string, s: Stance | null) => {
    const linked = ids.filter((id) => p.notes[findingId].targetIds.includes(id))
    edit.run(cmdSetStance(p, findingId, linked.length ? linked : [head.id], s))
    setUsing(false)
  }
  const addMemo = () => {
    const cmd = cmdCreateMemo(ctx, tr(`Memo: ${head.name.slice(0, 40) || 'phrase'}`, `Memo: ${head.name.slice(0, 40) || 'frase'}`), head.id)
    edit.run(cmd)
    go({ tab: 'memos', noteId: cmd.noteId })
  }

  return (
    <div className="phrase-panel">
      <div className="row-head">
        <h4>{tr(`Chosen phrase · ${quoteWhere(head, source)}`, `Frase elegida · ${quoteWhere(head, source)}`)}</h4>
        <span className="head-tools">
          <MoreMenu
            label={tr('More about this phrase', 'Más sobre esta frase')}
            items={[
              { label: tr('Write a memo about it', 'Escribir un memo sobre ella'), icon: NotebookPen, onSelect: addMemo },
              ...(isWhole ? [] : [{ label: tr('Link it to another phrase', 'Vincularla con otra frase'), hint: tr('Contradicts, explains, supports…', 'Contradice, explica, apoya…'), icon: Link2, onSelect: () => setLinking(true) }]),
            ]}
          />
          <CloseButton label={tr('Close (Esc)', 'Cerrar (Esc)')} onClick={onClose} />
        </span>
      </div>
      <div className="phrase-card">
        {head.check === 'no-coincide' && <p className="form-hint">{tr('Its text does not match the document.', 'Su texto no coincide con el documento.')}</p>}
        {showText && !isWhole && quoteText(p, head).trim() && <p className="phrase-copy">{quoteText(p, head)}</p>}
        <div className="pills">
          {codes.map((c) => (
            <span key={c.id} className="pill" style={{ ['--c' as string]: codeColor(c) }}>
              <button className="pill-name" title={tr(`See all the phrases of ${c.name}`, `Ver todas las frases de ${c.name}`)} onClick={() => go({ tab: 'codigos', codeId: c.id })}>
                {c.name}
              </button>
              <button className="pill-x" aria-label={tr(`Remove ${c.name} from this phrase`, `Quitar ${c.name} de esta frase`)} title={tr('Remove', 'Quitar')} onClick={() => removeLabel(c.id)}>
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
        {labeling ? (
          <LabelPicker
            p={p}
            source={source}
            exclude={codes.map((c) => c.id)}
            recent={edit.recentCodeIds}
            focus
            onPick={(id) => addLabel(id)}
            onCreate={(name) => {
              const code = makeCode(name, undefined, nextColor(p))
              addLabel(code.id, code)
            }}
            onEscape={() => setLabeling(false)}
          />
        ) : (
          <button className="lk-btn" onClick={() => setLabeling(true)}>
            {tr('+ Label', '+ Etiqueta')}
          </button>
        )}

        {!isWhole && (
          <>
            <hr className="sep" />
            {used.length > 0 && <h4>{used.length === 1 ? tr('In your finding', 'En tu hallazgo') : tr('In your findings', 'En tus hallazgos')}</h4>}
            {used.map((f) => (
              <div key={f.id} className="used-in">
                <button className="finding-link" onClick={() => go({ tab: 'hallazgos', findingId: f.id })}>
                  {f.claim}
                </button>
                <StanceButtons about={f.claim} value={ids.some((id) => f.against.includes(id)) ? 'against' : 'support'} onChange={(s) => setStance(f.id, s)} />
                <button className="lk-btn calm" onClick={() => setStance(f.id, null)}>
                  {tr('Take it out of this finding', 'Sacarla de este hallazgo')}
                </button>
              </div>
            ))}
            {using ? (
              <FindingPicker
                p={p}
                exclude={used.map((f) => f.id)}
                onPick={setStance}
                onCreate={(claim) => {
                  edit.run(cmdCreateFinding(ctx, claim, { support: [head.id] }))
                  setUsing(false)
                }}
                onCancel={() => setUsing(false)}
              />
            ) : (
              <button className="lk-btn" onClick={() => setUsing(true)}>
                {used.length ? tr('+ Another finding', '+ Otro hallazgo') : tr('Use it in a finding', 'Usar en un hallazgo')}
              </button>
            )}
            <hr className="sep" />
            <h4>{tr('Your note', 'Tu nota')}</h4>
            <DraftTextarea key={head.id} className="note-field" value={head.description ?? ''} rows={2} placeholder={tr('What caught your attention?', '¿Qué te llamó la atención?')} onCommit={(v) => edit.run(cmdUpdateQuotation(p, head.id, { description: v.trim() || undefined }))} />
          </>
        )}
        <MemoChips p={p} ids={[...new Set(g.flatMap((s) => s.noteIds))]} go={go} />
        {!isWhole && <QuoteLinkList p={p} quotationId={head.id} active go={go} edit={edit} />}
        {linking && <QuoteLinkPicker p={p} from={head} edit={edit} onClose={() => setLinking(false)} />}
      </div>
      <div className="phrase-foot">
        {asking ? (
          <div className="confirm" role="alertdialog" aria-label={tr('Remove the mark', 'Quitar la marca')}>
            <p>{used.length ? tr('It also leaves your findings. Labels and memos stay.', 'También sale de tus hallazgos. Las etiquetas y los memos quedan.') : tr('Labels and memos stay.', 'Las etiquetas y los memos quedan.')}</p>
            <div className="ask-buttons">
              <button
                className="danger small"
                onClick={() => {
                  edit.run(combine(tr('Remove the mark', 'Quitar la marca'), g.map((s) => cmdDeleteQuotation(p, s.id))))
                  onClose()
                }}
              >
                {tr('Remove it', 'Quitarla')}
              </button>
              <button className="ghost small" autoFocus onClick={() => setAsking(false)}>
                {tr('Cancel', 'Cancelar')}
              </button>
            </div>
          </div>
        ) : (
          <button
            className="lk-btn calm"
            onClick={() => {
              // With nothing written on it there is nothing to lose: it goes right away (and can be undone).
              if (used.length || head.description?.trim() || codes.length > 1) return setAsking(true)
              edit.run(combine(tr('Remove the mark', 'Quitar la marca'), g.map((s) => cmdDeleteQuotation(p, s.id))))
              onClose()
            }}
          >
            {tr('Remove the mark', 'Quitar la marca')}
          </button>
        )}
        {(num || authors.length > 0) && (
          <small title={num && tr('The number never changes: use it to cite the phrase', 'El número no cambia: sirve para citar la frase')}>
            {[num && tr(`Quote ${quoteRef(num.doc, num.quote)}`, `Cita ${quoteRef(num.doc, num.quote)}`), authors.length > 0 && tr(`by ${listNames(authors)}`, `por ${listNames(authors)}`)].filter(Boolean).join(' · ')}
          </small>
        )}
      </div>
    </div>
  )
}
