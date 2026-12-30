import { describe, expect, it } from 'vitest'
import { isChromium, platformOf } from './firstSteps.ts'

const MAC_CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15'
const WIN_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
const MAC_FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'

describe('first steps guide', () => {
  it('recognizes Mac and Windows', () => {
    expect(platformOf(MAC_CHROME)).toBe('mac')
    expect(platformOf(MAC_SAFARI)).toBe('mac')
    expect(platformOf(WIN_EDGE)).toBe('windows')
    expect(platformOf('')).toBe('mac')
  })

  it('tells Chrome/Edge from Safari and Firefox', () => {
    expect(isChromium(MAC_CHROME)).toBe(true)
    expect(isChromium(WIN_EDGE)).toBe(true)
    expect(isChromium(MAC_SAFARI)).toBe(false)
    expect(isChromium(MAC_FIREFOX)).toBe(false)
  })
})
