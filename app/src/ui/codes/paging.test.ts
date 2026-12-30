import { describe, expect, it } from 'vitest'
import { firstInGroups } from './paging.ts'

describe('first quotes of a grouped list', () => {
  const groups: [string, number[]][] = [
    ['A', [1, 2, 3]],
    ['B', [4, 5]],
    ['C', [6, 7, 8, 9]],
  ]

  it('if they all fit, the list stays the same', () => {
    expect(firstInGroups(groups, 9)).toEqual(groups)
    expect(firstInGroups(groups, 100)).toEqual(groups)
  })

  it('cuts inside a group and leaves out the following ones', () => {
    expect(firstInGroups(groups, 4)).toEqual([
      ['A', [1, 2, 3]],
      ['B', [4]],
    ])
  })

  it('cuts right at the edge of a group', () => {
    expect(firstInGroups(groups, 5)).toEqual([
      ['A', [1, 2, 3]],
      ['B', [4, 5]],
    ])
  })

  it('with no room it shows nothing', () => {
    expect(firstInGroups(groups, 0)).toEqual([])
    expect(firstInGroups([], 10)).toEqual([])
  })
})
