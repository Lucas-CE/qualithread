// Which documents to work on: all of them, a document group or a single one (value of the DocScope selector).

import type { Project } from '../../qdpx/model.ts'

/** '' = all · 'set:<id>' = group · 'doc:<id>' = one document */
export function scopeSources(p: Project, scope: string): string[] | undefined {
  if (scope.startsWith('set:')) return p.sets[scope.slice(4)]?.sourceIds ?? []
  if (scope.startsWith('doc:')) return [scope.slice(4)]
  return undefined
}
