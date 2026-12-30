// Document data used for comparing in the analysis: groups it belongs to and variables (age, area, position…). Closed,
// they show as a single summary line; open, everything is edited right here.

import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { locale, tr } from '../../i18n.ts'
import { formatValue } from '../../analysis/query.ts'
import type { Project, Source, Variable } from '../../qdpx/model.ts'
import { cmdCreateSet, cmdCreateVariable, cmdSetVariableValue, cmdToggleSetMember, makeSet, makeVariable, parseVariableValue } from '../../store/commands.ts'
import { DraftInput, type Edit } from '../edit.tsx'
import type { Go } from '../nav.ts'

const TYPES: [Variable['type'], string][] = [
  ['Text', tr('Text', 'Texto')],
  ['Integer', tr('Whole number', 'Número entero')],
  ['Float', tr('Decimal number', 'Número decimal')],
  ['Boolean', tr('Yes / No', 'Sí / No')],
  ['Date', tr('Date', 'Fecha')],
]

export function DocumentDetails({ p, source, edit, go }: { p: Project; source: Source; edit: Edit; go: Go }) {
  const groups = Object.values(p.sets).filter((g) => g.sourceIds.includes(source.id))
  const otherGroups = Object.values(p.sets).filter((g) => !g.sourceIds.includes(source.id) && !g.codeIds.length && !g.noteIds.length)
  const vars = Object.values(p.variables).sort((a, b) => a.name.localeCompare(b.name, locale))
  const cases = Object.values(p.cases).filter((c) => c.sourceIds.includes(source.id))
  const [newVar, setNewVar] = useState<{ name: string; type: Variable['type'] } | null>(null)
  const [newGroup, setNewGroup] = useState<string | null>(null)
  const [open, setOpen] = useState(false)

  const value = (v: Variable) => source.variableValues.find((x) => x.variableId === v.id)?.value ?? null
  const setValue = (v: Variable, raw: string) => {
    const parsed = parseVariableValue(v.type, raw)
    if (parsed === null && raw.trim()) return // a mistyped number does not erase the previous value
    edit.run(cmdSetVariableValue(p, source.id, v.id, parsed))
  }
  const addGroup = (name: string) => {
    const g = makeSet(name, { sourceIds: [source.id] })
    edit.run({ ...cmdCreateSet(g), label: tr(`Create group ${g.name} with ${source.name}`, `Crear grupo ${g.name} con ${source.name}`) })
  }

  if (!open) {
    const filled = vars.flatMap((v) => {
      const x = value(v)
      return x === null || formatValue(x) === '' ? [] : [{ v, text: formatValue(x) }]
    })
    const empty = !groups.length && !filled.length && !cases.length
    return (
      <button
        className={`doc-summary${empty ? ' empty' : ''}`}
        aria-expanded={false}
        title={tr("See and edit the document's groups and variables", 'Ver y editar los grupos y variables del documento')}
        onClick={() => setOpen(true)}
      >
        {empty ? (
          <span className="doc-summary-add">
            <Plus size={13} /> {tr('Groups and variables', 'Grupos y variables')}
          </span>
        ) : (
          <span className="doc-summary-items">
            {groups.map((g) => (
              <span key={g.id} className="sum-item sum-group">
                <span className="sum-dot" aria-hidden />
                {g.name}
              </span>
            ))}
            {cases.map((c) => (
              <span key={c.id} className="sum-item sum-case">
                {c.name}
              </span>
            ))}
            {filled.map(({ v, text }) => (
              <span key={v.id} className="sum-item">
                <span className="sum-name">{v.name}</span> {text}
              </span>
            ))}
          </span>
        )}
        {!empty && (
          <span className="doc-summary-edit">
            {tr('Edit', 'Editar')} <ChevronDown size={14} />
          </span>
        )}
      </button>
    )
  }

  return (
    <div className="doc-details open">
      <div className="doc-details-head">
        <span>{tr('Groups and variables', 'Grupos y variables')}</span>
        <button className="ghost small" aria-expanded onClick={() => setOpen(false)}>
          {tr('Done', 'Listo')} <ChevronUp size={14} />
        </button>
      </div>
      <div className="detail-row">
        <span className="detail-label">{tr('Groups', 'Grupos')}</span>
        <div className="chips">
          {groups.map((g) => (
            <span key={g.id} className="code-chip-wrap">
              <button className="chip link" onClick={() => go({ tab: 'grupos', setId: g.id })}>
                ▦ {g.name}
              </button>
              <button className="chip-x" title={tr(`Remove from group ${g.name}`, `Quitar del grupo ${g.name}`)} onClick={() => edit.run(cmdToggleSetMember(p, g.id, 'sourceIds', source.id))}>
                <X size={12} />
              </button>
            </span>
          ))}
          {newGroup === null ? (
            <select
              className="ghost-select"
              value=""
              aria-label={tr('Add to a group', 'Agregar a un grupo')}
              onChange={(e) => {
                const v = e.target.value
                if (v === '__nuevo__') setNewGroup('')
                else if (v) edit.run(cmdToggleSetMember(p, v, 'sourceIds', source.id))
              }}
            >
              <option value="">{tr('+ group', '+ grupo')}</option>
              {otherGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
              <option value="__nuevo__">{tr('New group…', 'Nuevo grupo…')}</option>
            </select>
          ) : (
            <input
              autoFocus
              className="inline-input"
              placeholder={tr('Group name, then Enter', 'Nombre del grupo y Enter')}
              value={newGroup}
              onChange={(e) => setNewGroup(e.target.value)}
              onBlur={() => setNewGroup(null)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newGroup.trim()) {
                  addGroup(newGroup)
                  setNewGroup(null)
                } else if (e.key === 'Escape') setNewGroup(null)
              }}
            />
          )}
        </div>
      </div>

      <div className="detail-row">
        <span className="detail-label">{tr('Variables', 'Variables')}</span>
        <div className="vars">
          {vars.map((v) => (
            <label key={v.id} className="var">
              <span className="var-name">{v.name}</span>
              {v.type === 'Boolean' ? (
                <select value={value(v) === null ? '' : value(v) ? 'si' : 'no'} onChange={(e) => setValue(v, e.target.value === 'si' ? 'sí' : e.target.value)}>
                  <option value="">—</option>
                  <option value="si">{tr('Yes', 'Sí')}</option>
                  <option value="no">{tr('No', 'No')}</option>
                </select>
              ) : (
                <DraftInput
                  key={`${source.id}-${v.id}`}
                  className="var-input"
                  value={formatValue(value(v))}
                  placeholder={v.type === 'Date' ? tr('yyyy-mm-dd', 'aaaa-mm-dd') : '—'}
                  onCommit={(raw) => setValue(v, raw)}
                />
              )}
            </label>
          ))}
          {newVar ? (
            <span className="var new">
              <input
                autoFocus
                className="inline-input"
                placeholder={tr('Name (e.g. Age)', 'Nombre (p. ej. Edad)')}
                value={newVar.name}
                onChange={(e) => setNewVar({ ...newVar, name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setNewVar(null)
                  if (e.key === 'Enter' && newVar.name.trim()) {
                    edit.run(cmdCreateVariable(makeVariable(newVar.name, newVar.type)))
                    setNewVar(null)
                  }
                }}
              />
              <select value={newVar.type} onChange={(e) => setNewVar({ ...newVar, type: e.target.value as Variable['type'] })}>
                {TYPES.map(([t, label]) => (
                  <option key={t} value={t}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                className="primary small"
                disabled={!newVar.name.trim()}
                onClick={() => {
                  edit.run(cmdCreateVariable(makeVariable(newVar.name, newVar.type)))
                  setNewVar(null)
                }}
              >
                {tr('Create', 'Crear')}
              </button>
              <button className="ghost small" onClick={() => setNewVar(null)}>
                {tr('Cancel', 'Cancelar')}
              </button>
            </span>
          ) : (
            <button className="ghost small" onClick={() => setNewVar({ name: '', type: 'Text' })} title={tr('A variable applies to all documents: age, area, position…', 'Una variable vale para todos los documentos: edad, zona, cargo…')}>
              <Plus size={13} /> {tr('variable', 'variable')}
            </button>
          )}
        </div>
      </div>

      {cases.length > 0 && (
        <div className="detail-row">
          <span className="detail-label">{tr('Cases', 'Casos')}</span>
          <div className="chips">
            {cases.map((c) => (
              <span key={c.id} className="chip case">
                {c.name}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
