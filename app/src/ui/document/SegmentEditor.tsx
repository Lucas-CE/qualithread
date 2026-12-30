import { useMemo, useState } from 'react'
import { lang, tr } from '../../i18n.ts'
import { formatTime } from '../../qdpx/transcripts.ts'
import type { Segment } from '../../qdpx/textEdit.ts'
import type { Correction } from '../../store/correct.ts'
import type { Edit } from '../edit.tsx'

/**
 * Correct a text segment by segment (the paragraphs of a document, or those of a transcript with their minute).
 * `build` puts together the correction from what was typed; on saving, the quotes stay on the same words.
 */
export function SegmentEditor({
  segments,
  quotes,
  build,
  edit,
  onDone,
  onSeek,
  note,
}: {
  segments: Segment[]
  /** positions of the quotes in the text, to say how many there are in each segment */
  quotes: { start: number; end: number }[]
  build: (bodies: string[]) => Correction | null
  edit: Edit
  onDone: () => void
  onSeek?: (ms: number) => void
  note?: string
}) {
  const [drafts, setDrafts] = useState(() => segments.map((s) => s.text))
  const cmd = useMemo(() => build(drafts), [build, drafts])
  const timed = segments.some((s) => s.timeMs !== undefined)
  const changed = drafts.filter((d, i) => d !== segments[i].text).length
  const save = () => {
    if (cmd) edit.run(cmd)
    onDone()
  }
  return (
    <div
      className={`segment-editor${timed ? ' timed' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onDone()
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save()
      }}
    >
      {segments.map((s, i) => {
        const n = quotes.filter((a) => a.start < s.end && a.end > s.start).length
        return (
          <div key={s.start} className={`te-seg${drafts[i] !== s.text ? ' changed' : ''}`}>
            <div className="te-meta">
              {timed &&
                (s.timeMs !== undefined ? (
                  <button
                    type="button"
                    className="te-time"
                    disabled={!onSeek}
                    title={onSeek ? tr('Listen from here', 'Escuchar desde aquí') : undefined}
                    onClick={() => onSeek?.(s.timeMs!)}
                  >
                    {formatTime(s.timeMs)}
                  </button>
                ) : (
                  <span className="te-time">—</span>
                ))}
              {n > 0 && <span className="te-quotes">{n === 1 ? tr('1 quote', '1 cita') : tr(`${n} quotes`, `${n} citas`)}</span>}
            </div>
            <textarea
              aria-label={tr(`Paragraph ${i + 1}`, `Párrafo ${i + 1}`)}
              value={drafts[i]}
              rows={Math.max(1, Math.ceil(drafts[i].length / 80))}
              spellCheck
              lang={lang}
              autoFocus={i === 0}
              onChange={(e) => {
                const v = e.target.value
                setDrafts((d) => d.map((x, j) => (j === i ? v : x)))
              }}
            />
          </div>
        )
      })}
      <div className="te-foot">
        <button className="primary small" disabled={!cmd} onClick={save}>
          {tr('Save correction', 'Guardar corrección')}
        </button>
        <button className="ghost small" onClick={onDone}>
          {tr('Cancel', 'Cancelar')}
        </button>
        <span className="muted small">
          {cmd
            ? tr(`${changed === 1 ? '1 paragraph corrected' : `${changed} paragraphs corrected`}. The quotes stay on the same words.`, `${changed === 1 ? '1 párrafo corregido' : `${changed} párrafos corregidos`}. Las citas siguen en las mismas palabras.`)
            : timed
              ? tr('Correct the text; the times and quotes are kept.', 'Corrige el texto; los tiempos y las citas se mantienen.')
              : tr('Correct the text; the quotes are kept.', 'Corrige el texto; las citas se mantienen.')}
        </span>
        {cmd && cmd.dropped > 0 && (
          <span className="warn-text small">
            {cmd.dropped === 1 ? tr('You erased all the text of 1 quote: it will be deleted.', 'Borraste todo el texto de 1 cita: se eliminará.') : tr(`You erased all the text of ${cmd.dropped} quotes: they will be deleted.`, `Borraste todo el texto de ${cmd.dropped} citas: se eliminarán.`)}
          </span>
        )}
        {cmd && note && <span className="muted small">{note}</span>}
      </div>
    </div>
  )
}
