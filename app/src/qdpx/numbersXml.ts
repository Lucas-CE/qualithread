// The fixed numbers of documents and quotes inside an exported project: an XML comment (see numbersComment in export.ts).

import type { Numbers } from './model.ts'

export const NUMBERS_MARK = 'qualithread-numbers '

/** Reads the numbers of a project's XML; undefined if the file does not bring them (or they are damaged). */
export function numbersIn(xml: string): Numbers | undefined {
  const at = xml.lastIndexOf(`<!--${NUMBERS_MARK}`)
  if (at === -1) return undefined
  try {
    const rows = JSON.parse(xml.slice(at + 4 + NUMBERS_MARK.length, xml.indexOf('-->', at))) as unknown[]
    const out: Numbers = {}
    for (const r of rows) {
      const [id, scope, n] = r as [unknown, unknown, unknown]
      if (typeof id === 'string' && typeof scope === 'string' && Number.isInteger(n) && (n as number) > 0) out[id] = { scope, n: n as number }
    }
    return out
  } catch {
    return undefined
  }
}
