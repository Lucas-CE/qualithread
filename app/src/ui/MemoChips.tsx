import type { Project } from '../qdpx/model.ts'
import type { Go } from './nav.ts'

export function MemoChips({ p, ids, go }: { p: Project; ids: string[]; go: Go }) {
  if (!ids.length) return null
  return (
    <div className="chips">
      {ids.map((id) => (
        <button
          key={id}
          className="memo-chip"
          onClick={(e) => {
            e.stopPropagation()
            go({ tab: 'memos', noteId: id })
          }}
        >
          ✎ {p.notes[id]?.name ?? 'Memo'}
        </button>
      ))}
    </div>
  )
}
