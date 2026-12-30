// How to name, in the interface, the program that exported a project.

import { EXPORT_ORIGIN } from './export.ts'
import { tr } from '../i18n.ts'

/** Was the file exported by this same app (a backup or a shared copy)? */
export function isOwnExport(origin: string | undefined): boolean {
  return origin === EXPORT_ORIGIN
}

/** "ATLAS.ti 26.0.1 33971, macOS Version 15.2 (Build 24C101)" → "ATLAS.ti 26.0.1"; our own origin → "this app". */
export function shortOrigin(origin: string): string {
  if (isOwnExport(origin)) return tr('this app', 'esta app')
  const m = /^(.*?\d+(?:\.\d+)*)/.exec(origin)
  return m ? m[1] : origin
}
