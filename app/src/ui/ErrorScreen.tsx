// Error screen: if something fails while drawing the app, instead of a blank page there is a friendly notice with
// "Reload" and "Report a problem". It deletes nothing: what is saved on this computer is still there.

import { LifeBuoy, RotateCw } from 'lucide-react'
import { Component, useState, type ReactNode } from 'react'
import { pendingSaves } from '../store/session.ts'
import { Logo } from './chrome.tsx'
import { openReport } from './reportDialog.ts'
import { tr } from '../i18n.ts'

/** Catches errors while drawing (createRoot does the logging, see rootErrorOptions in diagnostics/capture.ts). */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? <CrashScreen /> : this.props.children
  }
}

function CrashScreen() {
  const [reloading, setReloading] = useState(false)
  const reload = async () => {
    setReloading(true)
    // Before reloading, let whatever was on its way finish saving (5 s at most).
    await Promise.race([pendingSaves().catch(() => undefined), new Promise((r) => setTimeout(r, 5000))])
    location.reload()
  }
  return (
    <div className="crash" role="alert">
      <div className="crash-box">
        <Logo size={28} />
        <h1>{tr('Something failed in the app', 'Algo falló en la app')}</h1>
        <p>
          {tr('Your work was not deleted: what was already saved on this computer is still there. Reload to continue where you were.', 'Tu trabajo no se borró: lo que ya estaba guardado en este computador sigue ahí. Vuelve a cargar para seguir donde estabas.')}
        </p>
        <p className="muted small">
          {tr('If it happens again, use “Report a problem” and send the text to whoever helps you with the app. It does not include your interviews or your codes.', 'Si vuelve a pasar, usa «Reportar un problema» y manda el texto a quien te ayuda con la app. No incluye tus entrevistas ni tus códigos.')}
        </p>
        <div className="crash-actions">
          <button className="primary" onClick={() => void reload()} disabled={reloading}>
            <RotateCw size={15} className={reloading ? 'spin' : undefined} /> {reloading ? tr('Reloading…', 'Volviendo a cargar…') : tr('Reload', 'Volver a cargar')}
          </button>
          <button className="ghost" onClick={openReport}>
            <LifeBuoy size={15} /> {tr('Report a problem', 'Reportar un problema')}
          </button>
        </div>
      </div>
    </div>
  )
}
