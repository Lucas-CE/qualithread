// Automatic backups of the project: list and restore.

import { useEffect, useState } from 'react'
import type { BackupInfo } from '../store/browser.ts'
import { InstallHint } from './FirstSteps.tsx'
import { locale, tr } from '../i18n.ts'

export interface BackupsApi {
  list: () => Promise<BackupInfo[]>
  /** saves a backup now */
  now: () => Promise<void>
  restore: (name: string) => Promise<void>
}

function fmt(d: Date): string {
  return d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
}

export function Backups({ api }: { api: BackupsApi }) {
  const [list, setList] = useState<BackupInfo[]>()
  const [confirm, setConfirm] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const [error, setError] = useState<string>()
  /** whether the browser committed to not deleting the app's data to free up space */
  const [persisted, setPersisted] = useState<boolean>()

  useEffect(() => {
    let live = true
    navigator.storage
      ?.persisted?.()
      .then((p) => live && setPersisted(p))
      .catch(() => {})
    api
      .list()
      .then((l) => live && setList(l))
      .catch(() => live && setList([]))
    return () => {
      live = false
    }
    // Only when the card is shown; after that it is refreshed by hand.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = async () => setList(await api.list())

  const saveNow = (
      <button
        className="ghost small"
        disabled={!!busy}
        onClick={async () => {
          setBusy('ahora')
          try {
            await api.now()
            await refresh()
          } finally {
            setBusy(undefined)
          }
        }}
      >
        {busy === 'ahora' ? tr('Saving backup…', 'Guardando copia…') : tr('Save a backup now', 'Guardar una copia ahora')}
      </button>
  )

  return (
    <section className="card backups-card">
      <div className="card-head">
        <h2>{tr('Backups', 'Copias de seguridad')}</h2>
        {saveNow}
      </div>
      <p className="muted small">
        {tr(<>When you open the project, and every 10 minutes, a backup is saved in this browser (the last 12), so you can go back if something goes wrong. To have a copy outside
        the browser, use <strong>Export → Whole project</strong>.</>, <>Al abrir el proyecto y cada 10 minutos se guarda una copia en este navegador (las últimas 12), para volver atrás si algo sale mal. Para tener una copia fuera
        del navegador, usa <strong>Exportar → Proyecto completo</strong>.</>)}
      </p>
      {persisted === false && <InstallHint />}
      {error && <p className="error-box small">{error}</p>}
      {list && list.length === 0 && <p className="muted small">{tr('No backups yet.', 'Todavía no hay copias.')}</p>}
      {list && list.length > 0 && (
        <ul className="backups">
          {list.map((b, i) => (
            <li key={b.name}>
              <span>
                {fmt(b.at)}
                {i === 0 && <span className="muted small"> {tr('· the most recent', '· la más reciente')}</span>}
              </span>
              <span className="muted small">{Math.max(1, Math.round(b.bytes / 1024)).toLocaleString(locale)} KB</span>
              {confirm === b.name ? (
                <span className="confirm">
                  <span className="small">{tr('Go back to how the project was at that moment? (A backup of the current state is saved first.)', '¿Volver a como estaba el proyecto en ese momento? (Antes se guarda una copia de lo actual.)')}</span>
                  <button
                    className="primary small"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(b.name)
                      setError(undefined)
                      try {
                        await api.restore(b.name)
                      } catch (e) {
                        console.error(e)
                        setError(tr(`It could not be restored: ${(e as Error).message}`, `No se pudo restaurar: ${(e as Error).message}`))
                        setBusy(undefined)
                      }
                    }}
                  >
                    {busy === b.name ? tr('Restoring…', 'Restaurando…') : tr('Yes, restore', 'Sí, restaurar')}
                  </button>
                  <button className="ghost small" onClick={() => setConfirm(undefined)}>
                    {tr('Cancel', 'Cancelar')}
                  </button>
                </span>
              ) : (
                <button className="ghost small" onClick={() => setConfirm(b.name)}>
                  {tr('Restore…', 'Restaurar…')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
