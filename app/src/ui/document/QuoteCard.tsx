// Card of a quote, in the list next to the document or in the margin next to its text: it can be edited when it is
// active.

import { Link2, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { tr } from '../../i18n.ts'
import { authorsOf, quoteText } from '../../analysis/query.ts'
import type { Project, Selection, Source } from '../../qdpx/model.ts'
import { cmdAddCoding, cmdCreateMemo, cmdDeleteQuotation, cmdRemoveCoding, cmdUpdateQuotation, combine, makeCode } from '../../store/commands.ts'
import { CodePicker, DraftTextarea, type Edit } from '../edit.tsx'
import { codeColor, codesOf, nextColor } from '../helpers.ts'
import { MemoChips } from '../MemoChips.tsx'
import { QuoteLinkList, QuoteLinkPicker } from './QuoteLinks.tsx'
import type { Go } from '../nav.ts'
import { quoteRef, quoteWhere } from './quoteId.ts'

/** “by Ana”, “by Ana and Pedro”: who created or coded these quotes (only if the project has several people). */
function byLine(p: Project, g: Selection[]): string | undefined {
  if (Object.keys(p.users).length < 2) return undefined
  const names = [...new Set(g.flatMap((s) => authorsOf(p, s)))].map((id) => p.users[id]?.name).filter((n): n is string => !!n)
  if (!names.length) return undefined
  return tr(`by ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`}`, `por ${names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} y ${names.at(-1)}`}`)
}

/** Card of a quote (or of a group of quotes with the same anchor). If it is active, it can be edited. */
export function QuoteCard({
  p,
  group: g,
  source,
  active,
  go,
  edit,
  onClick,
  num,
  onClose,
  inMargin = false,
}: {
  p: Project
  group: Selection[]
  source: Source
  active: boolean
  go: Go
  edit: Edit
  onClick: () => void
  /** number of the document and of the quote in it (“3:12”); without it, it only says where it is */
  num?: { doc: number; quote: number }
  /** if given, the card shows a button to close it */
  onClose?: () => void
  /** in the margin, next to its highlighted text: does not repeat the quote's text */
  inMargin?: boolean
}) {
  const [adding, setAdding] = useState(false)
  const [linking, setLinking] = useState(false)
  const [confirming, setConfirming] = useState(false)
  if (confirming && !active) setConfirming(false)
  const head = g[0]
  const codes = [...new Map(g.flatMap((s) => codesOf(p, s)).map((c) => [c.id, c])).values()]
  const noteIds = [...new Set(g.flatMap((s) => s.noteIds))]
  const isWhole = head.anchor.kind === 'whole'
  const by = byLine(p, g)

  const removeCode = (codeId: string) =>
    edit.run(
      combine(
        tr(`Remove ${p.codes[codeId]?.name ?? 'code'}`, `Quitar ${p.codes[codeId]?.name ?? 'código'}`),
        g.flatMap((s) => s.codingIds.filter((cid) => p.codings[cid]?.codeId === codeId).map((cid) => cmdRemoveCoding(p, cid))),
      ),
    )

  const addMemo = () => {
    const cmd = cmdCreateMemo({ userId: edit.userId }, tr(`Memo: ${head.name.slice(0, 40) || 'quote'}`, `Memo: ${head.name.slice(0, 40) || 'cita'}`), head.id)
    edit.run(cmd)
    go({ tab: 'memos', noteId: cmd.noteId })
  }

  return (
    <li className={`quote${active ? ' active' : ''}${head.check === 'no-coincide' ? ' mismatch' : ''}`} onClick={onClick}>
      <div className="quote-meta">
        <span className="quote-where">
          {num && num.doc > 0 && (
            <span className="quote-ref" title={tr(`Document ${num.doc}, quote ${num.quote}. The number never changes: use it to cite the quote`, `Documento ${num.doc}, cita ${num.quote}. El número no cambia: sirve para citarla`)}>
              {tr('Quote', 'Cita')} {quoteRef(num.doc, num.quote)}
            </span>
          )}
          <span className="quote-place">{quoteWhere(head, source)}</span>
        </span>
        {(by || head.check === 'no-coincide' || onClose) && (
          <span className="quote-meta-end">
            {by && <span className="quote-author">{by}</span>}
            {head.check === 'no-coincide' && <span className="bad">{tr('mismatch', 'no coincide')}</span>}
            {onClose && (
              <button
                className="icon-btn quote-close"
                title={tr('Close (Esc)', 'Cerrar (Esc)')}
                aria-label={tr('Close the quote', 'Cerrar la cita')}
                onClick={(e) => {
                  e.stopPropagation()
                  onClose()
                }}
              >
                <X size={14} />
              </button>
            )}
          </span>
        )}
      </div>
      {!(inMargin && !isWhole) && <p className="quote-text">{quoteText(p, head)}</p>}
      {active && !isWhole ? (
        <DraftTextarea
          className="quote-comment-edit"
          value={head.description ?? ''}
          placeholder={tr('Comment on the quote…', 'Comentario de la cita…')}
          rows={2}
          onCommit={(v) => edit.run(cmdUpdateQuotation(p, head.id, { description: v.trim() || undefined }))}
        />
      ) : (
        head.description && <p className="quote-comment">{head.description}</p>
      )}
      <div className="chips">
        {codes.map((c) => (
          <span key={c.id} className="code-chip-wrap">
            <button
              className="code-chip"
              style={{ ['--c' as string]: codeColor(c) }}
              onClick={(e) => {
                e.stopPropagation()
                go({ tab: 'codigos', codeId: c.id })
              }}
            >
              {c.name}
            </button>
            {active && (
              <button
                className="chip-x"
                title={tr(`Remove ${c.name} from this quote`, `Quitar ${c.name} de esta cita`)}
                onClick={(e) => {
                  e.stopPropagation()
                  removeCode(c.id)
                }}
              >
                <X size={12} />
              </button>
            )}
          </span>
        ))}
        {active && !adding && (
          <button
            className="ghost small"
            onClick={(e) => {
              e.stopPropagation()
              setAdding(true)
            }}
          >
            <Plus size={13} /> {tr('code', 'código')}
          </button>
        )}
      </div>
      {active && adding && (
        <CodePicker
          p={p}
          exclude={codes.map((c) => c.id)}
          onPick={(codeId) => {
            edit.run(cmdAddCoding(p, { userId: edit.userId }, head.id, codeId))
            edit.touchCode(codeId)
            setAdding(false)
          }}
          onCreate={(name) => {
            const code = makeCode(name, undefined, nextColor(p))
            edit.run(cmdAddCoding(p, { userId: edit.userId }, head.id, code.id, code))
            edit.touchCode(code.id)
            setAdding(false)
          }}
          onClose={() => setAdding(false)}
        />
      )}
      <MemoChips p={p} ids={noteIds} go={go} />
      {!isWhole && <QuoteLinkList p={p} quotationId={head.id} active={active} go={go} edit={edit} />}
      {active && linking && <QuoteLinkPicker p={p} from={head} edit={edit} onClose={() => setLinking(false)} />}
      {active && confirming && (
        <div className="quote-confirm" role="alertdialog" aria-label={tr('Delete the quote', 'Eliminar la cita')} onClick={(e) => e.stopPropagation()}>
          <span>{g.length > 1 ? tr(`Delete these ${g.length} quotes? Codes and memos stay.`, `¿Eliminar estas ${g.length} citas? Los códigos y memos quedan.`) : tr('Delete the quote? Codes and memos stay.', '¿Eliminar la cita? Los códigos y memos quedan.')}</span>
          <span className="quote-confirm-buttons">
            <button className="ghost small" ref={focusQuietly} onClick={() => setConfirming(false)}>
              {tr('Cancel', 'Cancelar')}
            </button>
            <button
              className="danger small"
              onClick={() => {
                setConfirming(false)
                edit.run(combine(tr('Delete quote', 'Eliminar cita'), g.map((s) => cmdDeleteQuotation(p, s.id))))
                go({ tab: 'documentos', sourceId: source.id })
              }}
            >
              {tr('Yes, delete', 'Sí, eliminar')}
            </button>
          </span>
        </div>
      )}
      {active && !confirming && (
        <div className="quote-actions">
          <button
            className="ghost small"
            onClick={(e) => {
              e.stopPropagation()
              addMemo()
            }}
          >
            <Plus size={13} /> {tr('memo', 'memo')}
          </button>
          {!isWhole && !linking && (
            <button
              className="ghost small"
              title={tr('Link this quote to another (contradicts, supports, explains…)', 'Vincular esta cita con otra (contradice, apoya, explica…)')}
              onClick={(e) => {
                e.stopPropagation()
                setLinking(true)
              }}
            >
              <Link2 size={13} /> {tr('link', 'vincular')}
            </button>
          )}
          <button
            className="icon-btn quote-delete"
            title={g.length > 1 ? tr(`Delete these ${g.length} quotes`, `Eliminar estas ${g.length} citas`) : tr('Delete the quote', 'Eliminar la cita')}
            aria-label={g.length > 1 ? tr(`Delete these ${g.length} quotes`, `Eliminar estas ${g.length} citas`) : tr('Delete the quote', 'Eliminar la cita')}
            onClick={(e) => {
              e.stopPropagation()
              setConfirming(true)
            }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </li>
  )
}

/** Focuses “Cancel” when asking for confirmation, without scrolling the page (stable ref: only when it appears). */
function focusQuietly(el: HTMLButtonElement | null) {
  el?.focus({ preventScroll: true })
}
