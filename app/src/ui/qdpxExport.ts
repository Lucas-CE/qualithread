// Export the whole project to .qdpx, verify it (by reading the file again) and download it.
// Used by the Export menu and by the reminder to save a copy on disk.

import { exportQdpx, verifyExport, type ExportCheck } from '../qdpx/export.ts'
import type { Archive, Project } from '../qdpx/model.ts'
import { download, MIME } from './download.ts'
import { tr } from '../i18n.ts'

export interface QdpxSaved {
  fileName: string
  check: ExportCheck
  warnings: string[]
}

/** Throws an Error with a message to display if it fails or if verification finds differences. */
export async function downloadVerifiedQdpx(
  project: Project,
  archive: Archive,
  beforeExport: () => Promise<void>,
  progress: (message: string) => void,
): Promise<QdpxSaved> {
  progress(tr('Waiting for saving to finish…', 'Esperando que termine de guardarse…'))
  await beforeExport()
  progress(tr('Building the .qdpx file…', 'Armando el archivo .qdpx…'))
  let out: Awaited<ReturnType<typeof exportQdpx>>
  try {
    out = await exportQdpx(project, archive)
  } catch (e) {
    console.error(e)
    throw new Error(tr(`Could not export: ${(e as Error).message}`, `No se pudo exportar: ${(e as Error).message}`), { cause: e })
  }
  progress(tr('Verifying: reading the exported file again…', 'Verificando: volviendo a leer el archivo exportado…'))
  const check = await verifyExport(project, out.bytes)
  if (!check.ok) {
    console.error('Export verification', check.problems)
    throw new Error(tr(`Verification found differences, so it was not downloaded: ${check.problems.slice(0, 3).join(' ')}`, `La verificación encontró diferencias, así que no se descargó: ${check.problems.slice(0, 3).join(' ')}`))
  }
  download(out.bytes, out.fileName, MIME.zip)
  return { fileName: out.fileName, check, warnings: out.warnings }
}
