// Long grouped lists (the quotes of a code, by document): drawn in chunks.

/** How many quotes are added each time (“Show N more”), same as in the quote search. */
export const PAGE = 100

/** The first `limit` items of a grouped list, in the same order; groups that do not fit are left out. */
export function firstInGroups<T>(groups: [string, T[]][], limit: number): [string, T[]][] {
  const out: [string, T[]][] = []
  let left = limit
  for (const [id, items] of groups) {
    if (left <= 0) break
    out.push([id, items.length <= left ? items : items.slice(0, left)])
    left -= items.length
  }
  return out
}
