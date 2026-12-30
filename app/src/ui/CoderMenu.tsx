// "Who is coding?": top bar button to choose (or add) the person who is coding on this computer. What is
// coded afterwards is saved under their name. The choice is stored in the browser (see coder.ts); adding,
// renaming or removing a person are project changes, with undo.

import { Check, Pencil, Trash2, UserRound, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { codersOf } from '../analysis/agreement.ts'
import type { Project } from '../qdpx/model.ts'
import { cmdAddUser, cmdRemoveUser, cmdRenameUser, userByName, userWork, type UserWork } from '../store/commands.ts'
import type { Command } from '../store/ops.ts'
import { ConfirmDelete } from './edit.tsx'
import { initials, plural } from './helpers.ts'
import { locale, tr } from '../i18n.ts'
import { MOD } from './keys.ts'

const codificaciones = (n: number, extra = '') => `${n.toLocaleString(locale)} ${tr(`${extra}coding${n === 1 ? '' : 's'}`, n === 1 ? `codificación${extra}` : `codificaciones${extra && `${extra}s`}`)}`

/** "3 quotes, 5 codings and 1 memo" */
function workText(w: UserWork): string {
  const parts = [
    w.citas ? plural(w.citas, tr('quote', 'cita')) : '',
    w.codificaciones ? codificaciones(w.codificaciones) : '',
    w.memos ? plural(w.memos, 'memo') : '',
    w.documentos ? plural(w.documentos, tr('document', 'documento')) : '',
  ].filter(Boolean)
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} ${tr('and', 'y')} ${parts[parts.length - 1]}` : parts[0]
}

export function CoderMenu({
  p,
  current,
  onChoose,
  run,
  openSignal = 0,
}: {
  p: Project
  /** id of the current user (if any) */
  current: string | undefined
  onChoose: (id: string | undefined) => void
  run: (cmd: Command | null) => void
  /** when it changes, the menu opens (e.g. from the ⌘K search) */
  openSignal?: number
}) {
  const [open, setOpen] = useState(false)
  const [signal, setSignal] = useState(openSignal)
  if (signal !== openSignal) {
    setSignal(openSignal)
    setOpen(true)
  }
  const [name, setName] = useState('')
  /** person being renamed, and the new name */
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  /** person being removed, and who gets their work ('' = no author) */
  const [removing, setRemoving] = useState<{ id: string; to: string } | null>(null)
  const [notice, setNotice] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const counts = new Map(codersOf(p).map((c) => [c.id, c.codings]))
  const users = Object.values(p.users).sort((a, b) => a.name.localeCompare(b.name, locale))
  const me = current ? p.users[current] : undefined
  const existing = name.trim() ? userByName(p, name) : undefined

  const choose = (id: string | undefined) => {
    onChoose(id)
    setName('')
    setOpen(false)
  }
  const toggle = () => {
    setOpen((o) => !o)
    setRenaming(null)
    setRemoving(null)
    setNotice('')
  }

  const renameTaken = renaming ? userByName(p, renaming.name) : undefined
  const renameError = renaming && renameTaken && renameTaken.id !== renaming.id ? tr(`There is already someone called ${renameTaken.name}.`, `Ya hay alguien llamado ${renameTaken.name}.`) : ''
  const saveRename = () => {
    if (!renaming || renameError) return
    const cmd = cmdRenameUser(p, renaming.id, renaming.name)
    if (cmd) {
      run(cmd)
      setNotice(tr(`${p.users[renaming.id].name} is now called ${renaming.name.replace(/\s+/g, ' ').trim()}. Their work is still under their name.`, `${p.users[renaming.id].name} ahora se llama ${renaming.name.replace(/\s+/g, ' ').trim()}. Su trabajo sigue a su nombre.`))
    }
    setRenaming(null)
  }

  const startRemove = (id: string) => {
    setRenaming(null)
    const w = userWork(p, id)
    if (!w.total) {
      // They did nothing: removed right away (with undo).
      run(cmdRemoveUser(p, id))
      setNotice(tr(`${p.users[id].name} was removed. You can undo it (${MOD}Z).`, `Se quitó a ${p.users[id].name}. Puedes deshacerlo (${MOD}Z).`))
      return
    }
    const other = users.find((u) => u.id !== id)
    setRemoving({ id, to: other?.id ?? '' })
    setNotice('')
  }
  const remove = () => {
    if (!removing) return
    const who = p.users[removing.id]
    const cmd = cmdRemoveUser(p, removing.id, removing.to || null)
    if (!cmd || !who) return
    run(cmd)
    const merged = cmd.merged ? ` ${codificaciones(cmd.merged, tr('repeated ', ' repetida'))} ${cmd.merged === 1 ? tr('was combined with the one already there', 'se juntó con la que ya había') : tr('were combined with the ones already there', 'se juntaron con las que ya había')}.` : ''
    setNotice(tr(`${who.name} was removed${removing.to ? ` and their work went to ${p.users[removing.to]?.name}` : ' and their work was left without an author'}.${merged} You can undo it (${MOD}Z).`, `Se quitó a ${who.name}${removing.to ? ` y su trabajo pasó a ${p.users[removing.to]?.name}` : ' y su trabajo quedó sin autor'}.${merged} Puedes deshacerlo (${MOD}Z).`))
    setRemoving(null)
  }
  const add = () => {
    if (!name.trim()) return
    if (existing) return choose(existing.id)
    const cmd = cmdAddUser(p, name)
    if (!cmd) return
    run(cmd)
    choose(cmd.userId)
  }

  return (
    <div className="coder" ref={ref}>
      <button
        className={`coder-btn${me ? '' : ' unset'}`}
        onClick={toggle}
        aria-expanded={open}
        aria-label={me ? tr(`Who is coding: ${me.name}`, `Quién codifica: ${me.name}`) : tr('Who is coding?', '¿Quién codifica?')}
        title={me ? tr(`Coding as ${me.name}: what you code is saved under their name`, `Codificando como ${me.name}: lo que codifiques queda a su nombre`) : tr('Who is coding? Choose your name so that what you code has an author', '¿Quién codifica? Elige tu nombre para que lo que codifiques quede con autor')}
      >
        {me ? <span className="coder-avatar">{initials(me.name)}</span> : <UserRound size={15} />}
        <span className="coder-name">{me ? me.name : tr('Who is coding?', '¿Quién codifica?')}</span>
      </button>
      {open && (
        <div className="coder-panel" role="dialog" aria-label={tr('Who is coding', 'Quién codifica')}>
          <p className="coder-title">{tr('Who is coding?', '¿Quién codifica?')}</p>
          <p className="muted small coder-hint">
            {tr("The quotes, codings and memos you make from now on are saved under this person's name, and that is how they appear in the .qdpx. It is remembered in this browser.", 'Las citas, codificaciones y memos que hagas desde ahora quedan a nombre de esta persona, y así salen en el .qdpx. Se recuerda en este navegador.')}
          </p>
          {removing && p.users[removing.id] ? (
            <RemovePanel
              p={p}
              id={removing.id}
              to={removing.to}
              isMe={removing.id === current}
              onTo={(to) => setRemoving({ ...removing, to })}
              onConfirm={remove}
              onCancel={() => setRemoving(null)}
            />
          ) : (
            users.length > 0 && (
              <ul className="coder-list">
                {users.map((u) => {
                  const n = counts.get(u.id) ?? 0
                  if (renaming?.id === u.id) {
                    return (
                      <li key={u.id}>
                        <form
                          className="coder-rename"
                          onSubmit={(e) => {
                            e.preventDefault()
                            saveRename()
                          }}
                        >
                          <input
                            autoFocus
                            value={renaming.name}
                            aria-label={tr(`New name for ${u.name}`, `Nuevo nombre para ${u.name}`)}
                            aria-invalid={!!renameError}
                            onChange={(e) => setRenaming({ id: u.id, name: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.stopPropagation()
                                e.nativeEvent.stopImmediatePropagation()
                                setRenaming(null)
                              }
                            }}
                          />
                          <button type="submit" className="primary small" disabled={!renaming.name.trim() || !!renameError}>
                            {tr('Save', 'Guardar')}
                          </button>
                          <button type="button" className="ghost small" onClick={() => setRenaming(null)}>
                            {tr('Cancel', 'Cancelar')}
                          </button>
                          {renameError && <span className="coder-error">{renameError}</span>}
                        </form>
                      </li>
                    )
                  }
                  return (
                    <li key={u.id} className="coder-row">
                      <button className={`coder-opt${u.id === current ? ' on' : ''}`} onClick={() => choose(u.id)}>
                        <span className="coder-check">{u.id === current && <Check size={14} />}</span>
                        <span className="label">{u.name}</span>
                        <span className="n" title={`${n.toLocaleString(locale)} ${tr(n === 1 ? 'coding' : 'codings', n === 1 ? 'codificación' : 'codificaciones')}`}>
                          {n.toLocaleString(locale)}
                        </span>
                      </button>
                      <span className="coder-row-actions">
                        <button
                          className="icon-btn tiny"
                          title={tr(`Change the name of ${u.name}`, `Cambiar el nombre de ${u.name}`)}
                          aria-label={tr(`Change the name of ${u.name}`, `Cambiar el nombre de ${u.name}`)}
                          onClick={() => {
                            setRenaming({ id: u.id, name: u.name })
                            setNotice('')
                          }}
                        >
                          <Pencil size={13} />
                        </button>
                        <button className="icon-btn tiny" title={tr(`Remove ${u.name} from the project`, `Quitar a ${u.name} del proyecto`)} aria-label={tr(`Remove ${u.name}`, `Quitar a ${u.name}`)} onClick={() => startRemove(u.id)}>
                          <Trash2 size={13} />
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )
          )}
          {notice && (
            <p className="muted small coder-notice" role="status">
              {notice}
            </p>
          )}
          {!removing && (
          <form
            className="coder-add"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <input
              autoFocus={users.length === 0}
              value={name}
              placeholder={users.length ? tr('Someone else: their name', 'Otra persona: su nombre') : tr('Your name, e.g. Ana', 'Tu nombre, p. ej. Ana')}
              aria-label={tr('Name of the person coding', 'Nombre de quien codifica')}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="ghost small" disabled={!name.trim()}>
              {existing ? tr('Choose', 'Elegir') : tr('Add', 'Agregar')}
            </button>
          </form>
          )}
          {me && !removing && (
            <button className="ghost small coder-none" onClick={() => choose(undefined)}>
              {tr('Continue without a name', 'Seguir sin nombre')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/** Removing someone who did things: choose who gets their work (or leave it without an author) and confirm. */
function RemovePanel({
  p,
  id,
  to,
  isMe,
  onTo,
  onConfirm,
  onCancel,
}: {
  p: Project
  id: string
  to: string
  isMe: boolean
  onTo: (to: string) => void
  onConfirm: () => void
  onCancel: () => void
}) {
  const who = p.users[id]
  const w = userWork(p, id)
  const others = Object.values(p.users)
    .filter((u) => u.id !== id)
    .sort((a, b) => a.name.localeCompare(b.name, locale))
  const canLeave = !w.enCitasAjenas
  const ready = to ? !!p.users[to] : canLeave
  return (
    <div className="coder-remove" role="group" aria-label={tr(`Remove ${who.name}`, `Quitar a ${who.name}`)}>
      <div className="coder-remove-head">
        <p className="coder-remove-title">{tr('Remove', 'Quitar a')} {who.name}</p>
        <button className="icon-btn tiny" title={tr('Go back without removing anyone', 'Volver sin quitar a nadie')} aria-label={tr('Go back without removing anyone', 'Volver sin quitar a nadie')} onClick={onCancel}>
          <X size={14} />
        </button>
      </div>
      <p className="muted small">
        {tr('They made', 'Hizo')} {workText(w)}{tr('. What happens to their work?', '. ¿Qué pasa con su trabajo?')}
      </p>
      <label className={`coder-choice${others.length ? '' : ' disabled'}`}>
        <input type="radio" name="coder-to" checked={!!to} disabled={!others.length} onChange={() => others[0] && onTo(others[0].id)} />
        <span>{tr('Pass their work to…', 'Pasar su trabajo a…')}</span>
        <select
          value={to}
          disabled={!others.length}
          aria-label={tr('Person who receives their work', 'Persona que recibe su trabajo')}
          onChange={(e) => onTo(e.target.value)}
          onFocus={() => !to && others[0] && onTo(others[0].id)}
        >
          {!to && <option value="">{tr('Choose someone', 'Elige a alguien')}</option>}
          {others.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      {!others.length && <p className="muted small coder-choice-hint">{tr('There is no one else in the project. Add them first if you want to pass the work on.', 'No hay otra persona en el proyecto. Agrégala primero si quieres pasarle su trabajo.')}</p>}
      <label className={`coder-choice${canLeave ? '' : ' disabled'}`}>
        <input type="radio" name="coder-to" checked={!to} disabled={!canLeave} onChange={() => onTo('')} />
        <span>{tr('Leave without an author', 'Dejar sin autor')}</span>
      </label>
      {!canLeave && (
        <p className="muted small coder-choice-hint">
          {tr(<>Not possible: {codificaciones(w.enCitasAjenas)} on other people's quotes would end up under their names. Pass the work to
          someone.</>, <>No se puede: {codificaciones(w.enCitasAjenas)} en citas de otras personas {w.enCitasAjenas === 1 ? 'quedaría' : 'quedarían'} a nombre de ellas. Pasa su
          trabajo a alguien.</>)}
        </p>
      )}
      {isMe && <p className="muted small coder-choice-hint">{tr('This is you on this computer: after removing yourself, you continue without a name.', 'Eres tú en este computador: después de quitarte, sigues sin nombre.')}</p>}
      <div className="coder-remove-actions">
        {ready ? (
          <ConfirmDelete
            label={tr(`Remove ${who.name}`, `Quitar a ${who.name}`)}
            question={to ? tr(`Remove ${who.name} and pass their work to ${p.users[to]?.name}?`, `¿Quitar a ${who.name} y pasar su trabajo a ${p.users[to]?.name}?`) : tr(`Remove ${who.name} and leave their work without an author?`, `¿Quitar a ${who.name} y dejar su trabajo sin autor?`)}
            onConfirm={onConfirm}
          />
        ) : (
          <button className="ghost danger small" disabled>
            {tr('Remove', 'Quitar a')} {who.name}
          </button>
        )}
      </div>
    </div>
  )
}
