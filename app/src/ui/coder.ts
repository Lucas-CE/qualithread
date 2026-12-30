// Who is coding on this computer: a project user remembered in the browser (per project), not inside the
// project. This way each person who opens their copy is the author of what they code, and what is
// exported in the .qdpx carries their name (creatingUser).

import { useState } from 'react'
import type { Project } from '../qdpx/model.ts'

const key = (projectId: string) => `codificador:${projectId}`

function read(projectId: string): string | undefined {
  try {
    return localStorage.getItem(key(projectId)) ?? undefined
  } catch {
    return undefined
  }
}

/**
 * Current user of the project and how to change it. If the stored user is no longer in the project (e.g. its
 * creation was undone), there is no current user; if it comes back (redo), it is the current user again.
 */
export function useCurrentCoder(projectId: string, p: Project): [string | undefined, (id: string | undefined) => void] {
  const [stored, setStored] = useState(() => read(projectId))
  const set = (id: string | undefined) => {
    setStored(id)
    try {
      if (id) localStorage.setItem(key(projectId), id)
      else localStorage.removeItem(key(projectId))
    } catch {
      // no storage: only valid for this session
    }
  }
  return [stored && p.users[stored] ? stored : undefined, set]
}
