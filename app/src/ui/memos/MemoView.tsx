import type { Project } from '../../qdpx/model.ts'
import { cmdDeleteMemo, cmdUpdateMemo } from '../../store/commands.ts'
import { locale, tr } from '../../i18n.ts'
import { ConfirmDelete, DraftInput, DraftTextarea, type Edit } from '../edit.tsx'
import type { Go, Nav } from '../nav.ts'

export function MemoView({ p, noteId, go, edit }: { p: Project; noteId: string; go: Go; edit: Edit }) {
  const n = p.notes[noteId]
  const targetLabel = (id: string) => {
    if (p.codes[id]) return { label: `${tr('Code', 'Código')}: ${p.codes[id].name}`, nav: { tab: 'codigos', codeId: id } as Nav }
    if (p.sources[id]) return { label: `${tr('Document', 'Documento')}: ${p.sources[id].name}`, nav: { tab: 'documentos', sourceId: id } as Nav }
    const s = p.selections[id]
    if (s) {
      const txt = s.name || tr('quote', 'cita')
      return {
        label: `${tr('Quote', 'Cita')}: ${txt.length > 50 ? `${txt.slice(0, 50)}…` : txt}`,
        nav: { tab: 'documentos', sourceId: s.sourceId, selectionId: id } as Nav,
      }
    }
    return { label: tr('Another item', 'Otro objeto'), nav: undefined }
  }
  return (
    <div className="memoview">
      <header className="doc-head">
        <span className="kind">Memo</span>
        <DraftInput className="title-edit" value={n.name} required onCommit={(v) => edit.run(cmdUpdateMemo(p, noteId, { name: v }))} />
        {n.created && <p className="muted small">{tr('Created on', 'Creado el')} {new Date(n.created).toLocaleDateString(locale)}</p>}
        {(n.targetIds.length > 0 || p.projectNoteIds.includes(n.id)) && (
          <div className="chips">
            {p.projectNoteIds.includes(n.id) && <span className="chip">{tr('Project memo', 'Memo del proyecto')}</span>}
            {n.targetIds.map((id) => {
              const t = targetLabel(id)
              return (
                <button key={id} className="chip link" onClick={() => t.nav && go(t.nav)}>
                  {t.label}
                </button>
              )
            })}
          </div>
        )}
      </header>
      <DraftTextarea
        key={noteId}
        className="memo-edit"
        value={n.text}
        placeholder={tr('Write your ideas, questions or findings here…', 'Escribe aquí tus ideas, dudas o hallazgos…')}
        rows={18}
        onCommit={(v) => edit.run(cmdUpdateMemo(p, noteId, { text: v }))}
      />
      <div className="head-actions">
        <span className="muted small">{tr('Saves by itself as you type.', 'Se guarda solo mientras escribes.')}</span>
        <ConfirmDelete label={tr('Delete memo', 'Eliminar memo')} question={tr('Delete this memo?', '¿Eliminar el memo?')} onConfirm={() => edit.run(cmdDeleteMemo(p, noteId))} />
      </div>
    </div>
  )
}
