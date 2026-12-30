import { describe, expect, it } from 'vitest'
import { EXPORT_ORIGIN } from './export.ts'
import { isOwnExport, shortOrigin } from './origin.ts'

describe('shortOrigin', () => {
  it('shortens the long ATLAS.ti version', () => {
    expect(shortOrigin('ATLAS.ti 26.0.1 33971, macOS Version 15.2 (Build 24C101)')).toBe('ATLAS.ti 26.0.1')
  })
  it('never shows the internal name of this app', () => {
    expect(shortOrigin(EXPORT_ORIGIN)).toBe('this app')
    expect(isOwnExport(EXPORT_ORIGIN)).toBe(true)
    expect(isOwnExport('NVivo 14')).toBe(false)
  })
  it('recognizes the files exported before the app had an English name', () => {
    expect(isOwnExport('NuestraApp 0.1')).toBe(true)
  })
  it('leaves an origin without a version as it is', () => {
    expect(shortOrigin('QualCoder')).toBe('QualCoder')
  })
})
