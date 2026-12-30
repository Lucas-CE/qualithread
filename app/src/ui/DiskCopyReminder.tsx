// Reminder to save a copy of the project on the computer (.qdpx), when there is work that has been only in the
// browser for a while. The rules (when to remind) are in store/diskCopy.ts, with tests.

import { HardDriveDownload, X } from 'lucide-react'
import { useState } from 'react'
import type { Archive, Project } from '../qdpx/model.ts'
import { downloadVerifiedQdpx } from './qdpxExport.ts'
import type { DiskCopyApi } from './useDiskCopy.ts'
import { tr } from '../i18n.ts'

type Phase = { status: 'idle' } | { status: 'working'; message: string } | { status: 'done'; fileName: string } | { status: 'error'; message: string }

export function DiskCopyReminder({
  api,
  project,
  archive,
  beforeExport,
}: {
  api: DiskCopyApi
  project: Project
  archive: Archive
  beforeExport: () => Promise<void>
}) {
  const [phase, setPhase] = useState<Phase>({ status: 'idle' })
  if (!api.due && phase.status !== 'done') return null

  const save = async () => {
    try {
      const out = await downloadVerifiedQdpx(project, archive, beforeExport, (message) => setPhase({ status: 'working', message }))
      api.saved()
      setPhase({ status: 'done', fileName: out.fileName })
    } catch (e) {
      setPhase({ status: 'error', message: (e as Error).message })
    }
  }

  if (phase.status === 'done')
    return (
      <div className="disk-copy ok" role="status">
        <HardDriveDownload size={16} />
        <p>
          <strong>{tr('Copy saved:', 'Copia guardada:')} {phase.fileName}</strong> {tr('— it is in your Downloads folder. If you move it to iCloud Drive or a USB drive, it stays safe even if something happens to the computer. To open it again: “Import .qdpx” on the projects screen.', '— quedó en tu carpeta Descargas. Si la mueves a iCloud Drive o a un pendrive, queda a salvo aunque le pase algo al computador. Para volver a abrirla: «Importar .qdpx» en la pantalla de proyectos.')}
        </p>
        <button className="icon-btn" onClick={() => setPhase({ status: 'idle' })} aria-label={tr('Close', 'Cerrar')} title={tr('Close', 'Cerrar')}>
          <X size={15} />
        </button>
      </div>
    )

  return (
    <div className="disk-copy" role="status">
      <HardDriveDownload size={16} />
      <p>
        <strong>{tr('Your work', 'Tu trabajo')} {api.pending} {tr('is saved only in this browser.', 'está guardado solo en este navegador.')}</strong>{' '}
        {phase.status === 'working' ? (
          <span className="muted">{phase.message}</span>
        ) : phase.status === 'error' ? (
          <span className="error-text">{phase.message}</span>
        ) : (
          <span className="muted">{tr('Save a copy on your computer (.qdpx) in case the browser data is deleted.', 'Guarda una copia en tu computador (.qdpx) por si se borran los datos del navegador.')}</span>
        )}
      </p>
      <button className="primary small" onClick={save} disabled={phase.status === 'working'}>
        {phase.status === 'working' ? tr('Saving…', 'Guardando…') : tr('Save copy', 'Guardar copia')}
      </button>
      <button className="ghost small" onClick={api.later} disabled={phase.status === 'working'} title={tr('Remind me tomorrow', 'Volver a recordarlo mañana')}>
        {tr('Tomorrow', 'Mañana')}
      </button>
    </div>
  )
}
