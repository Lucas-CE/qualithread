// Choose which documents to work on: all of them, a document group or a single one.

import { tr } from '../../i18n.ts'
import type { Project } from '../../qdpx/model.ts'

export function DocScope({ p, value, onChange }: { p: Project; value: string; onChange: (v: string) => void }) {
  const groups = Object.values(p.sets).filter((g) => g.sourceIds.length > 0)
  return (
    <select className="scope-select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={tr('Documents', 'Documentos')}>
      <option value="">{tr('All documents', 'Todos los documentos')}</option>
      {groups.length > 0 && (
        <optgroup label={tr('Document groups', 'Grupos de documentos')}>
          {groups.map((g) => (
            <option key={g.id} value={`set:${g.id}`}>
              {g.name} ({g.sourceIds.length})
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label={tr('One document', 'Un documento')}>
        {p.sourceOrder.map((id) => (
          <option key={id} value={`doc:${id}`}>
            {p.sources[id].name}
          </option>
        ))}
      </optgroup>
    </select>
  )
}
