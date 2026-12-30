// Shortcut names as printed on this computer's keyboard: ⌘ on a Mac, Ctrl elsewhere (the app accepts both).

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.userAgent)
/** For text such as `${MOD}K`: “⌘K” or “Ctrl+K”. */
export const MOD = isMac ? '⌘' : 'Ctrl+'
export const SHIFT_MOD = isMac ? '⇧⌘' : 'Ctrl+Shift+'
