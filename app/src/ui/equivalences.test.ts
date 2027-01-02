import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EQUIVALENCES, placeOf, searchEquivalences, UI_SPOTS } from './equivalences.ts'
import { ANALYSIS_VIEWS, TAB_LABEL } from './nav.ts'

/** Text of all the interface components, to check that the named buttons exist. */
function uiSource(dir = import.meta.dirname): string {
  return readdirSync(dir, { withFileTypes: true })
    .map((d) => (d.isDirectory() ? uiSource(join(dir, d.name)) : d.name.endsWith('.tsx') ? readFileSync(join(dir, d.name), 'utf8') : ''))
    .join('\n')
}

const first = (q: string) => searchEquivalences(q)[0]

describe('Coming from ATLAS.ti: equivalents', () => {
  it('each equivalent leads to a place that exists', () => {
    const tabs = Object.keys(TAB_LABEL)
    const views = ANALYSIS_VIEWS.map((v) => v.id)
    for (const e of EQUIVALENCES) {
      const s = e.spot
      if ('nav' in s) {
        expect(tabs, e.id).toContain(s.nav.tab)
        expect(s.nav.tab, e.id).not.toBe('equivalencias')
        if (s.nav.tab === 'analisis' && s.nav.view) expect(views, e.id).toContain(s.nav.view)
      } else if ('ui' in s) expect(UI_SPOTS, e.id).toContain(s.ui)
      else expect(e.here, e.id).toBe('Not available yet')
    }
  })

  it('the named buttons exist in the interface', () => {
    const src = uiSource()
    for (const e of EQUIVALENCES.filter((x) => x.button)) expect(src.includes(e.button!), `${e.id}: "${e.button}"`).toBe(true)
  })

  it('unique ids, unique ATLAS.ti names and one note per row', () => {
    expect(new Set(EQUIVALENCES.map((e) => e.id)).size).toBe(EQUIVALENCES.length)
    expect(new Set(EQUIVALENCES.map((e) => e.atlas.toLowerCase())).size).toBe(EQUIVALENCES.length)
    for (const e of EQUIVALENCES) expect(e.note.length, e.id).toBeGreaterThan(10)
  })

  it('says where it is with the names used in the interface', () => {
    const byId = (id: string) => EQUIVALENCES.find((e) => e.id === id)!
    expect(placeOf(byId('query-tool'))).toBe('Analysis › Find quotes')
    expect(placeOf(byId('tabla'))).toBe('Analysis › Codes × documents')
    expect(placeOf(byId('fusionar-codigos'))).toBe('Labels (codes), on the code page')
    expect(placeOf(byId('exportar-proyecto'))).toBe('More › Export')
    expect(placeOf(byId('smart-codes'))).toBe('Not available yet')
  })

  it('finds by the ATLAS.ti name regardless of capitals or accents', () => {
    expect(first('query tool')?.id).toBe('query-tool')
    expect(first('QUERY')?.id).toBe('query-tool')
    expect(first('Query Tool')?.here).toBe('Find quotes')
    expect(first('code-document table')?.id).toBe('tabla')
    expect(first('code document')?.id).toBe('tabla')
    expect(first('tabla código-documento')?.id).toBe('tabla')
    expect(first('tabla codigo documento')?.id).toBe('tabla')
    expect(first('co-ocurrencia')?.id).toBe('coocurrencia')
    expect(first('coocurrencia')?.id).toBe('coocurrencia')
    expect(first('co-occurrence')?.id).toBe('coocurrencia')
    expect(first('network')?.id).toBe('redes')
    expect(first('word cloud')?.id).toBe('palabras')
    expect(first('hipervinculos')?.id).toBe('hipervinculos')
    expect(first('in vivo')?.id).toBe('in-vivo')
    expect(first('snapshot')?.here).toBe('Backups')
  })

  it('says what does not exist instead of leading somewhere else', () => {
    expect(first('smart codes')?.spot).toEqual({ none: true })
    expect(first('smart groups')?.spot).toEqual({ none: true })
    expect(first('códigos inteligentes')?.id).toBe('smart-codes')
  })

  it('by the name used here only if asked, and nothing for empty or unrelated text', () => {
    expect(searchEquivalences('autocod', { byHere: false }).map((e) => e.id)).toEqual(['autocodificar'])
    expect(searchEquivalences('find quotes', { byHere: false })).toEqual([])
    expect(searchEquivalences('find quotes').map((e) => e.id)).toContain('query-tool')
    expect(searchEquivalences('')).toEqual([])
    expect(searchEquivalences('xyzzy')).toEqual([])
  })
})
