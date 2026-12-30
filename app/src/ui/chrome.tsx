// Shared pieces of the app frame: the logo, the theme and language switches and the "⋯" menu of the bar in narrow windows.

import { Languages, LifeBuoy, Monitor, Moon, Sun } from 'lucide-react'
import { pendingSaves } from '../store/session.ts'
import { MoreMenu } from './document/MoreMenu.tsx'
import { openReport, useUnseenErrors } from './reportDialog.ts'
import { useTheme, type ThemePref } from './theme.ts'
import './chrome.css'
import { lang, setLang, tr, type Lang } from '../i18n.ts'

export function Logo({ size = 24 }: { size?: number }) {
  // A 3 × 3 grid whose squares grow toward the corner, where the last one takes the accent color.
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="0 0 113 113" aria-hidden>
      {LOGO_SIDES.map((side, i) => (
        <rect key={i} x={16 + 38 * (i % 3) - side / 2} y={16 + 38 * Math.floor(i / 3) - side / 2} width={side} height={side} />
      ))}
    </svg>
  )
}
const LOGO_SIDES = [12, 17, 22, 17, 22, 27, 22, 27, 32]

const THEMES: { id: ThemePref; label: string; icon: typeof Sun }[] = [
  { id: 'claro', label: tr('Light', 'Claro'), icon: Sun },
  { id: 'oscuro', label: tr('Dark', 'Oscuro'), icon: Moon },
  { id: 'sistema', label: tr('Same as system', 'Como el sistema'), icon: Monitor },
]

/** One-icon button that cycles light → dark → system. */
export function ThemeToggle() {
  const [pref, setPref] = useTheme()
  const i = THEMES.findIndex((t) => t.id === pref)
  const cur = THEMES[i]
  const next = THEMES[(i + 1) % THEMES.length]
  const Icon = cur.icon
  return (
    <button className="icon-btn theme-btn" onClick={() => setPref(next.id)} title={tr(`Theme: ${cur.label.toLowerCase()} · switch to ${next.label.toLowerCase()}`, `Tema: ${cur.label.toLowerCase()} · cambiar a ${next.label.toLowerCase()}`)} aria-label={tr('Change theme', 'Cambiar el tema')}>
      <Icon size={16} />
    </button>
  )
}

const LANGS: { id: Lang; short: string; label: string }[] = [
  { id: 'en', short: 'EN', label: 'English' },
  { id: 'es', short: 'ES', label: 'Español' },
]

/** Changes the language, which reloads the page: first, everything pending finishes saving. */
async function changeLang(next: Lang) {
  // A change made while waiting (or a field that saves on losing focus) starts another save.
  for (let last; last !== pendingSaves(); ) {
    last = pendingSaves()
    await last
  }
  // Time for the "unsaved changes" warning (session.ts) to be removed once the save ends.
  await new Promise((r) => setTimeout(r, 100))
  setLang(next)
}

/** Language switch: EN / ES, with the current one highlighted. */
export function LangToggle({ disabled }: { disabled?: boolean }) {
  return (
    <div className="lang-toggle" role="group" aria-label={tr('Language', 'Idioma')}>
      {LANGS.map((l) => (
        <button key={l.id} type="button" lang={l.id} aria-pressed={l.id === lang} aria-label={l.label} title={l.label} disabled={disabled} onClick={() => void changeLang(l.id)}>
          {l.short}
        </button>
      ))}
    </div>
  )
}

/** In narrow windows, the theme, the language and "Report a problem" come together in a "⋯" menu (chrome.css decides when). */
export function TopMore() {
  const [pref, setPref] = useTheme()
  const unseen = useUnseenErrors()
  const i = THEMES.findIndex((t) => t.id === pref)
  const cur = THEMES[i]
  const next = THEMES[(i + 1) % THEMES.length]
  return (
    <div className={`top-more${unseen ? ' has-dot' : ''}`}>
      <MoreMenu
        label={tr('More options', 'Más opciones')}
        items={[
          { label: tr(`Theme: ${cur.label.toLowerCase()}`, `Tema: ${cur.label.toLowerCase()}`), hint: tr(`Switch to ${next.label.toLowerCase()}`, `Cambiar a ${next.label.toLowerCase()}`), icon: cur.icon, onSelect: () => setPref(next.id) },
          // Written in the other language, for whoever is looking for it.
          { label: tr('Language: English', 'Idioma: español'), hint: tr('Cambiar a español', 'Switch to English'), icon: Languages, onSelect: () => void changeLang(lang === 'en' ? 'es' : 'en') },
          { label: tr('Report a problem', 'Reportar un problema'), hint: unseen ? tr('There was an error recently', 'Hubo un error hace poco') : undefined, icon: LifeBuoy, onSelect: openReport },
        ]}
      />
    </div>
  )
}
