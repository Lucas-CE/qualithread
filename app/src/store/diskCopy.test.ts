import { describe, expect, it } from 'vitest'
import { DAY_MS, HOUR_MS, loadDiskCopy, noteChange, noteCopy, pendingLabel, reminderDue, saveDiskCopy, snooze, type DiskCopy } from './diskCopy.ts'

const T0 = new Date(2026, 11, 20, 10, 0).getTime()

describe('disk copy reminder', () => {
  it('without changes it does not remind, even if no copy was ever saved', () => {
    expect(reminderDue({}, T0 + 30 * DAY_MS)).toBe(false)
    expect(reminderDue(noteCopy(T0), T0 + 30 * DAY_MS)).toBe(false)
  })

  it('the first time it reminds after one hour of work without a copy', () => {
    const s = noteChange({}, T0)
    expect(reminderDue(s, T0 + 59 * 60_000)).toBe(false)
    expect(reminderDue(s, T0 + HOUR_MS)).toBe(true)
  })

  it('the first pending change rules: later ones do not push it back', () => {
    const s = noteChange(noteChange({}, T0), T0 + 50 * 60_000)
    expect(s.pendingSince).toBe(T0)
  })

  it('after a copy, it reminds when the work without a copy is three days old', () => {
    let s: DiskCopy = noteCopy(T0)
    s = noteChange(s, T0 + DAY_MS)
    expect(reminderDue(s, T0 + 3 * DAY_MS)).toBe(false)
    expect(reminderDue(s, T0 + 4 * DAY_MS)).toBe(true)
  })

  it('saving a copy clears what was pending and postponed', () => {
    const s = noteCopy(T0 + 5 * DAY_MS)
    expect(s).toEqual({ lastCopyAt: T0 + 5 * DAY_MS })
    expect(reminderDue(s, T0 + 50 * DAY_MS)).toBe(false)
  })

  it('"Later" postpones it one day', () => {
    const due = noteChange({}, T0)
    const s = snooze(due, T0 + 2 * HOUR_MS)
    expect(reminderDue(s, T0 + 20 * HOUR_MS)).toBe(false)
    expect(reminderDue(s, T0 + 26 * HOUR_MS)).toBe(true)
  })

  it('says since when there is work without a copy', () => {
    expect(pendingLabel(T0, T0 + 3 * HOUR_MS)).toBe('from today')
    expect(pendingLabel(T0, T0 + DAY_MS)).toBe('since yesterday')
    expect(pendingLabel(T0, T0 + 3 * DAY_MS)).toMatch(/^since December 20$/)
  })

  it('is saved per project and tolerates damaged data', () => {
    const mem = new Map<string, string>()
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    saveDiskCopy('a', { lastCopyAt: 5, pendingSince: 7 }, store)
    expect(loadDiskCopy('a', store)).toEqual({ lastCopyAt: 5, pendingSince: 7, snoozedUntil: undefined })
    expect(loadDiskCopy('b', store)).toEqual({ lastCopyAt: undefined, pendingSince: undefined, snoozedUntil: undefined })
    mem.set('copia-en-disco:c', '{roto')
    expect(loadDiskCopy('c', store)).toEqual({})
    mem.set('copia-en-disco:d', '{"pendingSince":"ayer"}')
    expect(loadDiskCopy('d', store).pendingSince).toBeUndefined()
  })
})
