// A group: a set of documents (e.g. "Rural teachers") or codes (e.g. "Emotions").
// Document groups are used to filter and compare in Analysis.

import { Plus, X } from 'lucide-react'
import type { Project } from '../../qdpx/model.ts'
import { cmdDeleteSet, cmdToggleSetMember, cmdUpdateSet } from '../../store/commands.ts'
import { CodePicker, ConfirmDelete, DraftInput, DraftTextarea, type Edit } from '../edit.tsx'
import { codeColor } from '../helpers.ts'
import { tr } from '../../i18n.ts'
import { MemoChips } from '../MemoChips.tsx'
import type { Go } from '../nav.ts'
import { useState } from 'react'

export function SetView({ p, setId, go, edit }: { p: Project; setId: string; go: Go; edit: Edit }) {
  const s = p.sets[setId]
  const [addingCode, setAddingCode] = useState(false)
  const outside = p.sourceOrder.filter((id) => !s.sourceIds.includes(id))
  const toggle = (key: 'codeIds' | 'sourceIds', id: string) => edit.run(cmdToggleSetMember(p, setId, key, id))

  return (
    <div className="memoview">
      <header className="doc-head">
        <div className="doc-title-row">
          <span className="kind">{tr('Group', 'Grupo')}</span>
          <ConfirmDelete
            label={tr('Delete group', 'Eliminar grupo')}
            question={tr('The group is deleted; its documents and codes stay as they are. Delete it?', 'Se elimina el grupo; sus documentos y códigos quedan intactos. ¿Eliminar?')}
            onConfirm={() => {
              edit.run(cmdDeleteSet(p, setId))
              go({ tab: 'grupos' })
            }}
          />
        </div>
        <DraftInput key={setId} className="title-edit" value={s.name} required onCommit={(v) => edit.run(cmdUpdateSet(p, setId, { name: v }))} />
        <DraftTextarea
          key={`${setId}-d`}
          className="definition-edit"
          value={s.description ?? ''}
          placeholder={tr('What this group is for (optional)', 'Para qué sirve este grupo (opcional)')}
          rows={2}
          onCommit={(v) => edit.run(cmdUpdateSet(p, setId, { description: v.trim() || undefined }))}
        />
      </header>

      <section>
        <h3 className="section-title">
          {tr('Documents', 'Documentos')} <span className="muted">({s.sourceIds.length})</span>
        </h3>
        <div className="chips">
          {s.sourceIds.map((id) => (
            <span key={id} className="code-chip-wrap">
              <button className="chip link" onClick={() => go({ tab: 'documentos', sourceId: id })}>
                {p.sources[id]?.name ?? tr('Document not found', 'Documento no encontrado')}
              </button>
              <button className="chip-x" title={tr('Remove from group', 'Quitar del grupo')} onClick={() => toggle('sourceIds', id)}>
                <X size={12} />
              </button>
            </span>
          ))}
          {outside.length > 0 && (
            <select className="ghost-select" value="" aria-label={tr('Add document', 'Agregar documento')} onChange={(e) => e.target.value && toggle('sourceIds', e.target.value)}>
              <option value="">{tr('+ document', '+ documento')}</option>
              {outside.map((id) => (
                <option key={id} value={id}>
                  {p.sources[id].name}
                </option>
              ))}
            </select>
          )}
        </div>
        {s.sourceIds.length > 0 && (
          <button className="ghost small" onClick={() => go({ tab: 'analisis', view: 'citas', filter: { setIds: [setId] } })}>
            {tr('See the quotes in these documents →', 'Ver las citas de estos documentos →')}
          </button>
        )}
      </section>

      <section>
        <h3 className="section-title">
          {tr('Codes', 'Códigos')} <span className="muted">({s.codeIds.length})</span>
        </h3>
        <div className="chips">
          {s.codeIds.map((id) => (
            <span key={id} className="code-chip-wrap">
              <button className="code-chip" style={{ ['--c' as string]: codeColor(p.codes[id]) }} onClick={() => go({ tab: 'codigos', codeId: id })}>
                {p.codes[id]?.name ?? tr('Code not found', 'Código no encontrado')}
              </button>
              <button className="chip-x" title={tr('Remove from group', 'Quitar del grupo')} onClick={() => toggle('codeIds', id)}>
                <X size={12} />
              </button>
            </span>
          ))}
          {!addingCode && (
            <button className="ghost small" onClick={() => setAddingCode(true)}>
              <Plus size={13} /> {tr('code', 'código')}
            </button>
          )}
        </div>
        {addingCode && (
          <CodePicker
            p={p}
            codableOnly={false}
            exclude={s.codeIds}
            placeholder={tr('Find a code…', 'Buscar código…')}
            onPick={(id) => {
              toggle('codeIds', id)
              setAddingCode(false)
            }}
            onClose={() => setAddingCode(false)}
          />
        )}
      </section>

      {s.noteIds.length > 0 && (
        <section>
          <h3 className="section-title">Memos</h3>
          <MemoChips p={p} ids={s.noteIds} go={go} />
        </section>
      )}
    </div>
  )
}
