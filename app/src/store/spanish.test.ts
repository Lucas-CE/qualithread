import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// The Spanish interface: the same commands with ?lang saved as 'es' (the language is read once, when loading).
beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'lang' ? 'es' : null), setItem: () => undefined })
  vi.resetModules()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it('with the switch in Spanish, labels, default names and relations are the ones from before', async () => {
  const { cmdCreateCode, makeCode } = await import('./commands.ts')
  const { avQuoteName } = await import('./media.ts')
  const { RELATIONS } = await import('./network.ts')
  const { QUOTE_RELATIONS } = await import('./links.ts')
  const { pendingLabel } = await import('./diskCopy.ts')
  const { newProject } = await import('../qdpx/model.ts')
  const day = (d: number) => new Date(2026, 11, d, 12).getTime()
  expect(cmdCreateCode(makeCode('Carga')).label).toBe('Crear código Carga')
  expect(newProject(' ').name).toBe('Proyecto sin nombre')
  expect(avQuoteName(undefined, 65_000, 72_000)).toBe('Tramo 1:05 – 1:12')
  expect(RELATIONS).toEqual(['está asociado con', 'es causa de', 'es parte de', 'es un tipo de', 'contradice', 'es propiedad de'])
  expect(QUOTE_RELATIONS[0]).toBe('apoya')
  expect(pendingLabel(day(20), day(23))).toBe('desde el 20 de diciembre')
})
