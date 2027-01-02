import type { Project } from '../qdpx/model.ts'
import { studyData } from '../store/study.ts'
import type { Go } from './nav.ts'

export function MemoChips({ p, ids, go }: { p: Project; ids: string[]; go: Go }) {
  // Findings have their own place: here only the memos written by hand.
  const memos = ids.filter((id) => !studyData(p.notes[id]))
  if (!memos.length) return null
  return (
    <div className="chips">
      {memos.map((id) => (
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
