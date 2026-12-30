import { describe, expect, it } from 'vitest'
import { hasMoreContext, quoteContext, SHORT_MAX } from './quoteContext.ts'

/** position of `q` within `text` (the quote) */
const at = (text: string, q: string) => {
  const start = text.indexOf(q)
  return [start, start + q.length] as const
}

const INTERVIEW = [
  'Q: How do you feel about that?',
  '',
  "A: Tired. But it's a strange kind of tired, because sleep doesn't fix it. By Friday I feel like there's nothing left inside me, like I'm empty. Last year I was on sick leave for two months with stress and when I came back everything was the same.",
  '',
  'Q: What helped you through that time?',
].join('\n')

describe('quoteContext (short)', () => {
  it('shows the previous and the next sentence, without crossing paragraphs', () => {
    const q = "But it's a strange kind of tired, because sleep doesn't fix it."
    const c = quoteContext(INTERVIEW, ...at(INTERVIEW, q))
    expect(c.quote).toBe(q)
    expect(c.before).toBe('A: Tired. ')
    expect(c.after).toBe(" By Friday I feel like there's nothing left inside me, like I'm empty.")
  })

  it('if the quote starts mid-sentence, shows from the start of that sentence', () => {
    const q = "I feel like there's nothing left inside me"
    const c = quoteContext(INTERVIEW, ...at(INTERVIEW, q))
    expect(c.before).toBe('By Friday ')
    expect(c.after).toBe(", like I'm empty.")
  })

  it('at the end of the paragraph shows nothing from the next paragraph', () => {
    const q = 'when I came back everything was the same.'
    const c = quoteContext(INTERVIEW, ...at(INTERVIEW, q))
    expect(c.after).toBe('')
    expect(c.before).toBe('Last year I was on sick leave for two months with stress and ')
  })

  it('at the start of the paragraph shows nothing before', () => {
    const q = 'Q: What helped you through that time?'
    const c = quoteContext(INTERVIEW, ...at(INTERVIEW, q))
    expect(c.before).toBe('')
    expect(c.after).toBe('')
  })

  it('cuts long sentences at a word boundary, with an ellipsis', () => {
    const long = 'word '.repeat(60)
    const text = `${long}QUOTE ${long}end.`
    const [s, e] = at(text, 'QUOTE')
    const c = quoteContext(text, s, e)
    expect(c.before.startsWith('…')).toBe(true)
    expect(c.after.endsWith('…')).toBe(true)
    expect(c.before.length).toBeLessThanOrEqual(SHORT_MAX + 1)
    expect(c.after.length).toBeLessThanOrEqual(SHORT_MAX + 1)
    // does not cut words in half
    expect(c.before).toMatch(/^…word /)
    expect(c.after).toMatch(/ word…$/)
  })

  it('spaces and line breaks at the edge of the quote go to the context', () => {
    const text = 'Before it all. \nThe quote. \nAfter.'
    const c = quoteContext(text, text.indexOf(' \nThe'), text.indexOf('After'))
    expect(c.quote).toBe('The quote.')
  })

  it('tolerates ranges outside the text', () => {
    const c = quoteContext('Hello world.', -5, 99)
    expect(c).toEqual({ before: '', quote: 'Hello world.', after: '' })
  })
})

describe('quoteContext (long) and hasMoreContext', () => {
  it('the long version crosses paragraphs and the short one does not', () => {
    const q = "But it's a strange kind of tired, because sleep doesn't fix it."
    const [s, e] = at(INTERVIEW, q)
    const c = quoteContext(INTERVIEW, s, e, true)
    expect(c.before).toContain('Q: How do you feel about that?')
    expect(c.after).toContain('Q: What helped you through that time?')
    expect(hasMoreContext(INTERVIEW, s, e)).toBe(true)
  })

  it('does not offer more context if the short one already shows everything', () => {
    const text = 'Before. The quote. After.'
    expect(hasMoreContext(text, ...at(text, 'The quote.'))).toBe(false)
  })

  it('in a long text it starts at a paragraph or at a word', () => {
    const para = 'A filler sentence to make the paragraph longer. '.repeat(20)
    const text = `${para}\n\n${para}THE QUOTE. ${para}\n\n${para}`
    const c = quoteContext(text, ...at(text, 'THE QUOTE.'), true)
    expect(c.before === '' || c.before.startsWith('…') || c.before.startsWith('A')).toBe(true)
    expect(c.after.endsWith('…') || c.after.endsWith('.')).toBe(true)
  })
})
