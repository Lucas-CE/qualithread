// Data for the first steps guide: which computer and browser the app was opened in.

export type Platform = 'mac' | 'windows'

/** Mac or Windows according to the browser (Mac by default: the first test is on a Mac). */
export function platformOf(ua: string): Platform {
  return /Windows/i.test(ua) ? 'windows' : 'mac'
}

/** Chrome, Edge, Brave… (Chromium): where the app is tested and can be installed. Not Safari or Firefox. */
export function isChromium(ua: string): boolean {
  return /(Chrome|Chromium|CriOS|Edg)\//.test(ua)
}

/** Steps to export the whole project as .qdpx, according to the ATLAS.ti 26 manual. */
export const ATLAS_EXPORT_MENU: Record<Platform, string[]> = {
  mac: ['Project', 'Export', 'REFI-QDA Project (QDPX)'],
  windows: ['File', 'Export', 'QDPX Project Bundle'],
}
