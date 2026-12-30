import { locale, tr } from '../../i18n.ts'
import type { Code, Project, Selection } from '../../qdpx/model.ts'
import { codeColor, selectionsUnder } from '../helpers.ts'
import type { Go } from '../nav.ts'

export function CodeTree({
  p,
  byCode,
  activeId,
  filter,
  go,
}: {
  p: Project
  byCode: Map<string, Selection[]>
  activeId?: string
  filter: string
  go: Go
}) {
  const matches = (c: Code): boolean => !filter || c.name.toLowerCase().includes(filter) || c.childIds.some((id) => matches(p.codes[id]))
  const render = (id: string, depth: number) => {
    const c = p.codes[id]
    if (!matches(c)) return null
    const own = byCode.get(id)?.length ?? 0
    const total = c.childIds.length ? selectionsUnder(p, byCode, id).length : own
    return (
      <li key={id}>
        <button className={activeId === id ? 'on' : ''} style={{ paddingLeft: 10 + depth * 16 }} onClick={() => go({ tab: 'codigos', codeId: id })}>
          <span className={`dot${c.isCodable ? '' : ' folder'}`} style={{ ['--c' as string]: codeColor(c) }} />
          <span className="label">{c.name}</span>
          <span className="n" title={c.childIds.length ? tr('quotes including subcodes', 'citas incluyendo subcódigos') : tr('quotes', 'citas')}>
            {total}
          </span>
        </button>
        {c.childIds.length > 0 && <ul>{c.childIds.map((cid) => render(cid, depth + 1))}</ul>}
      </li>
    )
  }
  const sorted = [...p.rootCodeIds].sort((a, b) => p.codes[a].name.localeCompare(p.codes[b].name, locale))
  return <ul className="list tree">{sorted.map((id) => render(id, 0))}</ul>
}
