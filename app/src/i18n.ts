// Interface language. English unless the person switched to Spanish; the choice is saved in this browser.
// Every text sits next to its translation: tr('Open', 'Abrir'). It is read once when the page loads, so the
// switch reloads the page (the project is already saved on disk) and texts in module constants also change.
// Only what the interface says is translated: names, quotes and relations in a project are the person's data.

export type Lang = 'en' | 'es'
const KEY = 'lang'

function read(): Lang {
  try {
    // The landing page opens the app with ?lang=es or ?lang=en; it counts as a choice.
    const asked = typeof location !== 'undefined' ? /[?&]lang=(en|es)\b/.exec(location.search)?.[1] : undefined
    if (asked && typeof localStorage !== 'undefined') localStorage.setItem(KEY, asked)
    if (typeof localStorage !== 'undefined') return localStorage.getItem(KEY) === 'es' ? 'es' : 'en'
  } catch {
    // Storage blocked: English.
  }
  // Workers have no localStorage: they are created with { name: lang }.
  return typeof self !== 'undefined' && self.name === 'es' ? 'es' : 'en'
}

export const lang: Lang = read()
/** For toLocaleString, toLocaleDateString and localeCompare. */
export const locale = lang === 'es' ? 'es-CL' : 'en-US'

/** The text in the current language. Also takes JSX, or functions that build the text from values. */
export function tr<T>(en: T, es: T): T {
  return lang === 'es' ? es : en
}

export function setLang(next: Lang) {
  if (next === lang) return
  try {
    localStorage.setItem(KEY, next)
  } catch {
    return
  }
  // Drop ?lang= from the address, or it would win again after the reload.
  const url = new URL(window.location.href)
  url.searchParams.delete('lang')
  window.history.replaceState(window.history.state, '', url)
  window.location.reload()
}
