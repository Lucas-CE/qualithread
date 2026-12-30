import { Plus, X } from 'lucide-react'
import { useState } from 'react'
import { fold } from '../../analysis/query.ts'
import { locale, tr } from '../../i18n.ts'
import type { Code, Project, Selection } from '../../qdpx/model.ts'
import { cmdDeleteCode, cmdMergeCodes, cmdToggleSetMember, cmdUpdateCode, codeAndDescendants } from '../../store/commands.ts'
import { neighbors } from '../../store/network.ts'
import { CodePicker, ConfirmDelete, DraftInput, DraftTextarea, type Edit } from '../edit.tsx'
import { NEW_CODE_COLORS, codeColor, codePath, inProjectOrder, selectionsUnder } from '../helpers.ts'
import { MemoChips } from '../MemoChips.tsx'
import type { Go } from '../nav.ts'
import { QuoteInContext } from '../QuoteInContext.tsx'
import { firstInGroups, PAGE } from './paging.ts'

export function CodeView({
  p,
  code,
  byCode,
  go,
  edit,
  onNewChild,
  onNewMemo,
  onNetwork,
}: {
  p: Project
  code: Code
  byCode: Map<string, Selection[]>
  go: Go
  edit: Edit
  onNewChild: (name: string) => void
  onNewMemo: () => void
  /** creates a network with these codes and opens it */
  onNetwork: (codeIds: string[]) => void
}) {
  const [includeChildren, setIncludeChildren] = useState(true)
  const [child, setChild] = useState<string | null>(null)
  const [merging, setMerging] = useState(false)
  /** how many quotes are drawn: a code with thousands of quotes is shown in chunks */
  const [shown, setShown] = useState(PAGE)
  const sels = inProjectOrder(p, includeChildren ? selectionsUnder(p, byCode, code.id) : byCode.get(code.id) ?? [])
  const bySource = new Map<string, Selection[]>()
  for (const s of sels) {
    const list = bySource.get(s.sourceId)
    if (list) list.push(s)
    else bySource.set(s.sourceId, [s])
  }
  const docs = p.sourceOrder.filter((id) => bySource.has(id))
  const visible = firstInGroups(docs.map((sid): [string, Selection[]] => [sid, bySource.get(sid)!]), shown)
  const links = Object.values(p.links).filter((l) => l.originId === code.id || l.targetId === code.id)
  const sets = Object.values(p.sets).filter((s) => s.codeIds.includes(code.id))
  // Code groups it is not in yet (document groups are not offered).
  const codeGroups = Object.values(p.sets).filter((s) => !s.codeIds.includes(code.id) && !s.sourceIds.length)
  const blocked = codeAndDescendants(p, code.id)
  const parents = Object.values(p.codes)
    .filter((c) => !blocked.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const own = byCode.get(code.id)?.length ?? 0
  const twin = Object.values(p.codes).find((c) => c.id !== code.id && fold(c.name.trim()) === fold(code.name.trim()))

  return (
    <div className="codeview">
      <header className="doc-head">
        <span className="kind">
          <input
            type="color"
            className="color-pick"
            value={codeColor(code)}
            list="code-colors"
            title={tr('Code color', 'Color del código')}
            onChange={(e) => edit.run(cmdUpdateCode(p, code.id, { color: e.target.value }))}
          />
          <datalist id="code-colors">
            {NEW_CODE_COLORS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {code.isCodable ? tr('Code', 'Código') : tr('Category', 'Categoría')}
        </span>
        <DraftInput className="title-edit" value={code.name} required onCommit={(v) => edit.run(cmdUpdateCode(p, code.id, { name: v }))} />
        {twin && (
          <p className="small twin">
            {tr(`There is another code called “${twin.name}”.`, `Hay otro código que se llama «${twin.name}».`)}{' '}
            <button className="linkish" onClick={() => go({ tab: 'codigos', codeId: twin.id })}>
              {tr('See it', 'Verlo')}
            </button>
            {!blocked.has(twin.id) && (
              <>
                {' · '}
                <button
                  className="linkish"
                  title={tr('The quotes of this code move to the other one. It can be undone.', 'Las citas de este código pasan al otro. Se puede deshacer.')}
                  onClick={() => {
                    edit.run(cmdMergeCodes(p, code.id, twin.id))
                    go({ tab: 'codigos', codeId: twin.id })
                  }}
                >
                  {tr('Merge the two', 'Unir los dos')}
                </button>
              </>
            )}
          </p>
        )}
        <label className="muted small parent-pick">
          {tr('Inside', 'Dentro de')}{' '}
          <select value={code.parentId ?? ''} onChange={(e) => edit.run(cmdUpdateCode(p, code.id, { parentId: e.target.value || undefined }))}>
            <option value="">{tr('(top level)', '(nivel superior)')}</option>
            {parents.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentId ? `${codePath(p, c)} › ` : ''}
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <DraftTextarea
          className="definition-edit"
          value={code.description ?? ''}
          placeholder={tr("Code definition: what it includes, what it doesn't, an example…", 'Definición del código: qué incluye, qué no, un ejemplo…')}
          rows={3}
          onCommit={(v) => edit.run(cmdUpdateCode(p, code.id, { description: v.trim() || undefined }))}
        />
        <MemoChips p={p} ids={code.noteIds} go={go} />
        <div className="chips">
          {links.map((l) => {
              const otherId = l.originId === code.id ? l.targetId : l.originId
              const other = p.codes[otherId]
              const arrow = l.direction === 'OneWay' ? (l.originId === code.id ? '→' : '←') : '↔'
              return (
                <button key={l.id} className="chip link" onClick={() => other && go({ tab: 'codigos', codeId: other.id })}>
                  {arrow} {l.name ?? tr('linked to', 'vinculado a')}: {other?.name ?? tr('another object', 'otro objeto')}
                </button>
              )
            })}
          {sets.map((s) => (
            <span key={s.id} className="code-chip-wrap">
              <button className="chip link" onClick={() => go({ tab: 'grupos', setId: s.id })}>
                ▦ {s.name}
              </button>
              <button className="chip-x" title={tr(`Remove from the group ${s.name}`, `Quitar del grupo ${s.name}`)} onClick={() => edit.run(cmdToggleSetMember(p, s.id, 'codeIds', code.id))}>
                <X size={12} />
              </button>
            </span>
          ))}
          {codeGroups.length > 0 && (
            <select className="ghost-select" value="" aria-label={tr('Add to a code group', 'Agregar a un grupo de códigos')} onChange={(e) => e.target.value && edit.run(cmdToggleSetMember(p, e.target.value, 'codeIds', code.id))}>
              <option value="">{tr('+ group', '+ grupo')}</option>
              {codeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="head-actions">
          {child === null ? (
            <button className="ghost small" onClick={() => setChild('')}>
              <Plus size={13} /> {tr('Subcode', 'Subcódigo')}
            </button>
          ) : (
            <input
              autoFocus
              className="inline-input"
              placeholder={tr('Subcode name, then Enter', 'Nombre del subcódigo y Enter')}
              value={child}
              onChange={(e) => setChild(e.target.value)}
              onBlur={() => setChild(null)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onNewChild(child)
                  setChild(null)
                } else if (e.key === 'Escape') setChild(null)
              }}
            />
          )}
          <button className="ghost small" onClick={onNewMemo}>
            <Plus size={13} /> Memo
          </button>
          <button className="ghost small" onClick={() => onNetwork([code.id, ...neighbors(p, code.id)])} title={tr('A new network with this code, its relations, its category and its subcodes', 'Una red nueva con este código, sus relaciones, su categoría y sus subcódigos')}>
            {tr('See in a network', 'Ver en una red')}
          </button>
          <button className="ghost small" onClick={() => setMerging(true)} title={tr('Moves all its quotes to another code and deletes it (can be undone)', 'Pasa todas sus citas a otro código y lo elimina (se puede deshacer)')}>
            {tr('Merge into…', 'Fusionar con…')}
          </button>
          <ConfirmDelete
            label={tr('Delete code', 'Eliminar código')}
            question={
              own
                ? tr(`It will be removed from ${own} ${own === 1 ? 'quote' : 'quotes'}; the quotes are kept.${code.childIds.length ? ' Its subcodes move up one level.' : ''} Delete?`, `Se quitará de ${own} cita(s); las citas se conservan.${code.childIds.length ? ' Los subcódigos suben un nivel.' : ''} ¿Eliminar?`)
                : tr(`Delete the code?${code.childIds.length ? ' Its subcodes move up one level.' : ''}`, `¿Eliminar el código?${code.childIds.length ? ' Los subcódigos suben un nivel.' : ''}`)
            }
            onConfirm={() => {
              edit.run(cmdDeleteCode(p, code.id))
              go({ tab: 'codigos', codeId: code.parentId ?? '' })
            }}
          />
        </div>
        {merging && (
          <div className="merge-box">
            <p className="small">
              {tr(
                <>
                  Choose the code that stays: it will get the {sels.length} {sels.length === 1 ? 'quote' : 'quotes'} of “{code.name}”, its subcodes and memos. “{code.name}” is deleted.
                </>,
                <>
                  Elige el código que se queda: recibirá las {sels.length} citas de «{code.name}», sus subcódigos y memos. «{code.name}» se elimina.
                </>,
              )}
            </p>
            <CodePicker
              p={p}
              codableOnly={false}
              exclude={[...codeAndDescendants(p, code.id)]}
              placeholder={tr('Merge into…', 'Fusionar con…')}
              onPick={(into) => {
                edit.run(cmdMergeCodes(p, code.id, into))
                setMerging(false)
                go({ tab: 'codigos', codeId: into })
              }}
              onClose={() => setMerging(false)}
            />
          </div>
        )}
      </header>

      <div className="code-summary">
        <span>
          {tr(
            <>
              <strong>{sels.length.toLocaleString(locale)}</strong> {sels.length === 1 ? 'quote' : 'quotes'} in <strong>{docs.length}</strong>{' '}
              {docs.length === 1 ? 'document' : 'documents'}
            </>,
            <>
              <strong>{sels.length.toLocaleString(locale)}</strong> {sels.length === 1 ? 'cita' : 'citas'} en <strong>{docs.length}</strong>{' '}
              {docs.length === 1 ? 'documento' : 'documentos'}
            </>,
          )}
        </span>
        {sels.length > 0 && (
          <button className="ghost small" onClick={() => go({ tab: 'analisis', view: 'citas', filter: { codeIds: [code.id], includeChildren } })}>
            {tr('Open in quote search →', 'Abrir en el buscador de citas →')}
          </button>
        )}
        {code.childIds.length > 0 && (
          <label className="toggle">
            <input
              type="checkbox"
              checked={includeChildren}
              onChange={(e) => {
                setIncludeChildren(e.target.checked)
                setShown(PAGE)
              }}
            />{' '}
            {tr('include subcodes', 'incluir subcódigos')}
          </label>
        )}
      </div>
      {sels.length === 0 && <p className="muted small">{tr('To use this code, select text in a document and choose “Code…”.', 'Para usar este código, selecciona texto en un documento y elige «Codificar…».')}</p>}

      {visible.map(([sid, part]) => {
        const src = p.sources[sid]
        const list = bySource.get(sid)!
        return (
          <section key={sid} className="code-doc">
            <h3>
              <a onClick={() => go({ tab: 'documentos', sourceId: sid })}>{src.name}</a>
              <span className="qcard-count" title={tr(`${list.length} ${list.length === 1 ? 'quote' : 'quotes'} in this document`, `${list.length} ${list.length === 1 ? 'cita' : 'citas'} en este documento`)}>
                {list.length}
              </span>
            </h3>
            {part.map((s) => (
              <QuoteInContext key={s.id} p={p} sel={s} go={go} highlightCode={code.id} />
            ))}
          </section>
        )
      })}
      {sels.length > shown && (
        <button className="ghost" onClick={() => setShown((n) => n + PAGE)}>
          {tr(
            <>
              Show {Math.min(PAGE, sels.length - shown)} more ({sels.length - shown} left)
            </>,
            <>
              Mostrar {Math.min(PAGE, sels.length - shown)} más (quedan {sels.length - shown})
            </>,
          )}
        </button>
      )}
    </div>
  )
}
