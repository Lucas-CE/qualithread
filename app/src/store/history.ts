// Read the project history: the log saved with each change (see opsToSql in ops.ts). Its labels are stored in the
// language the interface had at the time, and are shown as stored.

import type { HistoryEntry } from '../analysis/history.ts'
import { tr } from '../i18n.ts'
import { isOwnExport, shortOrigin } from '../qdpx/origin.ts'
import type { Db } from './db.ts'

/** The whole history: first when the project was created or imported, then each change in order. */
export async function readHistory(db: Db): Promise<HistoryEntry[]> {
  const rows = await db.all('SELECT seq, ts, label FROM event_log ORDER BY seq')
  const out: HistoryEntry[] = rows.map((r) => ({ seq: Number(r.seq), at: new Date(String(r.ts)), label: String(r.label) }))
  const [start] = await db.all("SELECT value FROM meta WHERE key = 'imported_at'")
  const [proj] = await db.all('SELECT origin FROM project LIMIT 1')
  if (start?.value) {
    const origin = proj?.origin ? String(proj.origin) : ''
    const label = !origin
      ? tr('Create the project', 'Crear el proyecto')
      : isOwnExport(origin)
        ? tr('Open a copy of the project', 'Abrir una copia del proyecto')
        : tr(`Import the project from ${shortOrigin(origin)}`, `Importar el proyecto desde ${shortOrigin(origin)}`)
    out.unshift({ seq: 0, at: new Date(String(start.value)), label })
  }
  return out
}
