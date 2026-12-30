// Drawing colors as SVG attributes (not classes): that way the exported image looks the same outside the app.
// The export always uses the light palette (it is for Word or the thesis), even when viewed in dark mode.
export const NET_COLORS = {
  light: { node: '#ffffff', memo: '#fff8db', doc: '#f3f3f5', quote: '#f8f8fa', stroke: '#d4d4da', edge: '#52525b', text: '#0d0d12', sub: '#6c6c78', sel: '#4f46e5', halo: '#ffffff' },
  dark: { node: '#17171c', memo: '#29230f', doc: '#1d1d23', quote: '#1a1a1f', stroke: '#3b3b46', edge: '#a3a3ad', text: '#ededf0', sub: '#8e8e99', sel: '#7c74ff', halo: '#0c0c0f' },
} as const
export const MEMO_COLOR = '#f08c00'
export const DOC_COLOR = '#868e96'
export const OTHER_COLOR = '#adb5bd'
export const toLight: Record<string, string> = Object.fromEntries(
  (Object.keys(NET_COLORS.dark) as (keyof typeof NET_COLORS.dark)[]).map((k) => [NET_COLORS.dark[k], NET_COLORS.light[k]]),
)
