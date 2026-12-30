// Help on the home screen: how to bring a project from ATLAS.ti and similar programs, and the reminder to install the
// app. Meant for someone to follow alone, with nobody explaining next to them.

import { Check } from 'lucide-react'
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

/** How to bring a whole project from another program, for whoever already has one. */
export function BringProject({ importButton }: { importButton: ReactNode }) {
  return (
    <div className="first-steps">
      <ol className="first-step-list">
        <Step n={1} title={tr('Export it from your program', 'Expórtalo desde tu programa')}>
          <AtlasExportSteps />
          <p className="muted small">{tr('In NVivo and MAXQDA, look for “REFI-QDA” among the export options.', 'En NVivo y MAXQDA, busca «REFI-QDA» entre las opciones para exportar.')}</p>
        </Step>
        <Step n={2} title={tr('Bring it here', 'Tráelo aquí')}>
          <p className="muted small">
            {tr('Drag the .qdpx file onto this window or choose it with the button. Documents, quotes, codes, memos and groups are kept; the app tells you if something could not be brought in. Your original project is not touched.', 'Arrastra el archivo .qdpx a esta ventana o elígelo con el botón. Se conservan documentos, citas, códigos, memos y grupos; la app te dice si algo no se pudo traer. Tu proyecto original no se toca.')}
          </p>
          {importButton}
        </Step>
      </ol>
    </div>
  )
}

/** Outside Chrome or Edge: a warning before someone starts working, since their data could be deleted. */
export function BrowserHint() {
  if (isChromium(UA)) return null
  return (
    <p className="howto small">
      {tr('This app is tested in Chrome and Edge. Copy this link and open it there: in another browser your data could be deleted.', 'Esta app está probada en Chrome y Edge. Copia este link y ábrelo ahí: en otro navegador tus datos se podrían borrar.')}
    </p>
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
