// First steps guide on the home screen: install the app in Chrome, export the project from ATLAS.ti and bring it
// here. Meant for someone to follow alone, with nobody explaining next to them.

import { Check, Download } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { ATLAS_EXPORT_MENU, isChromium, platformOf, type Platform } from './firstSteps.ts'
import { promptInstall, useInstall } from './install.ts'
import { tr } from '../i18n.ts'

const UA = typeof navigator === 'undefined' ? '' : navigator.userAgent

/** Menu path such as "Project › Export › REFI-QDA Project (QDPX)", with each part highlighted. */
function MenuPath({ items }: { items: string[] }) {
  return (
    <span className="menu-path">
      {items.map((it, i) => (
        <span key={it}>
          {i > 0 && <span className="sep"> › </span>}
          <kbd>{it}</kbd>
        </span>
      ))}
    </span>
  )
}

/** How to export the whole project from ATLAS.ti, for Mac or Windows (picks this computer's). */
export function AtlasExportSteps() {
  const [os, setOs] = useState<Platform>(() => platformOf(UA))
  return (
    <div className="export-steps">
      <div className="segmented small" role="group" aria-label={tr('System of the computer with ATLAS.ti', 'Sistema del computador con ATLAS.ti')}>
        {(['mac', 'windows'] as const).map((x) => (
          <button key={x} type="button" className={os === x ? 'on' : ''} aria-pressed={os === x} onClick={() => setOs(x)}>
            {x === 'mac' ? 'Mac' : 'Windows'}
          </button>
        ))}
      </div>
      <ol>
        <li>{tr('Open your project in ATLAS.ti.', 'Abre tu proyecto en ATLAS.ti.')}</li>
        <li>
          {tr('In the menu', 'En el menú')} {os === 'mac' ? tr('at the top of the screen', 'de arriba de la pantalla') : tr('in the window', 'de la ventana')}{tr(', choose', ', elige')} <MenuPath items={ATLAS_EXPORT_MENU[os]} />.
          <span className="muted small"> {tr('If your ATLAS.ti is in another language, the menus are the same, translated.', 'Si tu ATLAS.ti está en español, son los mismos menús, traducidos.')}</span>
        </li>
        <li>{tr('Save the file somewhere you can find it, for example on the Desktop. You get a single file ending in .qdpx.', 'Guarda el archivo donde lo encuentres fácil, por ejemplo en el Escritorio. Queda un solo archivo terminado en .qdpx.')}</li>
      </ol>
    </div>
  )
}

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children: ReactNode }) {
  return (
    <li className={`first-step${done ? ' done' : ''}`}>
      <span className="step-num" aria-hidden>
        {done ? <Check size={14} /> : n}
      </span>
      <div className="step-body">
        <h3>
          {title}
          {done && <span className="visually-hidden"> {tr('(done)', '(listo)')}</span>}
        </h3>
        {children}
      </div>
    </li>
  )
}

/** "Install the app" step: a direct button if Chrome offers it, otherwise how to do it by hand. */
function InstallStep({ n }: { n: number }) {
  const { installed, canPrompt } = useInstall()
  const chromium = isChromium(UA)
  return (
    <Step n={n} done={installed} title={installed ? tr('App installed', 'App instalada') : tr('Install the app in Chrome', 'Instala la app en Chrome')}>
      {installed ? (
        <p className="muted small">{tr('It opens in its own window and from the Dock. Chrome does not delete its data even when space runs low.', 'Se abre en su propia ventana y desde el Dock. Chrome no borra sus datos aunque le falte espacio.')}</p>
      ) : !chromium ? (
        <p className="muted small">
          {tr('This app is tested in', 'Esta app está probada en')} <strong>Google Chrome</strong>{tr('. Copy this link, open it in Chrome and continue from there: in another browser your data could be deleted.', '. Copia este link, ábrelo en Chrome y sigue desde ahí: en otro navegador tus datos podrían borrarse.')}
        </p>
      ) : (
        <>
          <p className="muted small">{tr('This way it opens in its own window and from the Dock, and Chrome does not delete your data even when space runs low.', 'Así se abre en su propia ventana y desde el Dock, y Chrome no borra tus datos aunque le falte espacio.')}</p>
          {canPrompt ? (
            <button className="primary small" type="button" onClick={() => void promptInstall()}>
              <Download size={14} /> {tr('Install', 'Instalar')}
            </button>
          ) : (
            <p className="muted small">
              {tr('Click the install icon at the end of the address bar, or the ⋮ menu → Cast, save, and share → Install page as app.', 'Haz clic en el ícono de instalar al final de la barra de direcciones, o en el menú ⋮ → Transmitir, guardar y compartir → Instalar página como app.')}
            </p>
          )}
        </>
      )}
    </Step>
  )
}

/** Full guide for someone arriving for the first time (no projects yet). */
export function FirstSteps({ importButton, onCreate }: { importButton: ReactNode; onCreate?: () => void }) {
  return (
    <section className="first-steps card">
      <header>
        <p className="label-mono">{tr('First steps', 'Primeros pasos')}</p>
        <h2>{tr('Bring your ATLAS.ti project', 'Trae tu proyecto de ATLAS.ti')}</h2>
      </header>
      <ol className="first-step-list">
        <InstallStep n={1} />
        <Step n={2} title={tr('Export your project from ATLAS.ti', 'Exporta tu proyecto desde ATLAS.ti')}>
          <AtlasExportSteps />
        </Step>
        <Step n={3} title={tr('Bring it here', 'Tráelo aquí')}>
          <p className="muted small">
            {tr('Drag the .qdpx file onto this window or choose it with the button. Documents, quotes, codes, memos and groups are kept; the app tells you if something could not be brought in. Your ATLAS.ti project is not touched.', 'Arrastra el archivo .qdpx a esta ventana o elígelo con el botón. Se conservan documentos, citas, códigos, memos y grupos; la app te dice si algo no se pudo traer. Tu proyecto de ATLAS.ti no se toca.')}
          </p>
          {importButton}
        </Step>
      </ol>
      <footer className="muted small">
        {tr('Everything stays on this computer: nothing is uploaded to the internet. From time to time the app will remind you to save a copy to a file, in case the browser data is deleted.', 'Todo queda en este computador: nada se sube a internet. De vez en cuando la app te recordará guardar una copia en un archivo, por si se borran los datos del navegador.')}
        {onCreate && (
          <>
            {' '}
            {tr('Starting from scratch?', '¿Empiezas de cero?')}{' '}
            <button className="linkish" type="button" onClick={onCreate}>
              {tr('Create a new project', 'Crear un proyecto nuevo')}
            </button>
          </>
        )}
      </footer>
    </section>
  )
}

/** Short reminder to install for someone who already has projects (not shown if already installed). */
export function InstallHint() {
  const { installed, canPrompt } = useInstall()
  if (installed || !isChromium(UA)) return null
  return (
    <p className="install-hint muted small">
      {tr('Install the app so that Chrome never deletes this data.', 'Instala la app para que Chrome nunca borre estos datos.')}{' '}
      {canPrompt ? (
        <button className="linkish" type="button" onClick={() => void promptInstall()}>
          {tr('Install', 'Instalar')}
        </button>
      ) : (
        <>{tr('Install icon at the end of the address bar.', 'Ícono de instalar al final de la barra de direcciones.')}</>
      )}
    </p>
  )
}
