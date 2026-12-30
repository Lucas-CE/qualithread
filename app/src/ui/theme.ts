// Interface theme: light, dark or the system one. It is stored in this browser and applied as a `data-theme`
// attribute on <html>; the color variables in index.css do the rest.

import { useEffect, useState } from 'react'

export type ThemePref = 'sistema' | 'claro' | 'oscuro'
const KEY = 'tema'

export function readTheme(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'claro' || v === 'oscuro' ? v : 'sistema'
  } catch {
    return 'sistema'
  }
}

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Applies the preference to <html> (with 'sistema' it is resolved from the operating system). */
export function applyTheme(pref: ThemePref) {
  const dark = pref === 'oscuro' || (pref === 'sistema' && media().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

/** Current preference and its setter; follows system changes while the preference is 'sistema'. */
export function useTheme(): [ThemePref, (t: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readTheme)
  useEffect(() => {
    applyTheme(pref)
    try {
      if (pref === 'sistema') localStorage.removeItem(KEY)
      else localStorage.setItem(KEY, pref)
    } catch {
      // no storage: the theme is only valid for this session
    }
    if (pref !== 'sistema') return
    const m = media()
    const on = () => applyTheme('sistema')
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [pref])
  return [pref, setPref]
}

/** Effective theme ('light' | 'dark') of <html>, updated when it changes. */
export function useResolvedTheme(): 'light' | 'dark' {
  const read = () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const [t, setT] = useState<'light' | 'dark'>(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setT(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])
  return t
}
