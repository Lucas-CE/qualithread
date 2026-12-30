import { lang, type Lang } from '../i18n.ts'

/** Name of the example project (kept apart, so that knowing whether it is already open does not load the interviews). */
export const DEMO_NAMES: Record<Lang, string> = { en: 'Teacher wellbeing (example)', es: 'Bienestar docente (ejemplo)' }

/** The example's name in the interface language. */
export const DEMO_NAME = DEMO_NAMES[lang]

/** Whether a saved project is the example, in any language: it may have been opened before switching. */
export function isDemoName(name: string): boolean {
  return Object.values(DEMO_NAMES).includes(name)
}
