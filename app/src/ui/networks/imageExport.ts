// Export a network as an image (SVG to edit or print, PNG to paste into Word).
// The drawing only uses SVG attributes (no CSS classes), so the exported copy looks the same outside the app.
// What belongs to the interface (selection, dots to connect) has data-ui and is not exported.

import { tr } from '../../i18n.ts'
import type { Box } from './geometry.ts'

/** `recolor` changes fill and stroke colors (e.g. from the dark palette to the light one). */
export function svgMarkup(svg: SVGSVGElement, box: Box, recolor: Record<string, string> = {}): string {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.querySelectorAll('[data-ui]').forEach((n) => n.remove())
  clone.querySelectorAll('[fill], [stroke]').forEach((el) => {
    for (const attr of ['fill', 'stroke']) {
      const v = el.getAttribute(attr)
      if (v && recolor[v]) el.setAttribute(attr, recolor[v])
    }
  })
  const scene = clone.querySelector('[data-scene]')
  scene?.removeAttribute('transform')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`)
  clone.setAttribute('width', String(Math.round(box.w)))
  clone.setAttribute('height', String(Math.round(box.h)))
  clone.removeAttribute('class')
  clone.removeAttribute('style')
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  for (const [k, v] of Object.entries({ x: box.x, y: box.y, width: box.w, height: box.h, fill: '#ffffff' })) bg.setAttribute(k, String(v))
  clone.insertBefore(bg, clone.firstChild)
  return `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(clone)}`
}

/** PNG at twice the resolution (looks sharp in Word and on a projector). */
export async function pngBytes(markup: string, box: Box, scale = 2): Promise<Uint8Array> {
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(box.w * scale)
    canvas.height = Math.round(box.h * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(tr('The browser did not allow the image to be drawn.', 'El navegador no permitió dibujar la imagen.'))
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/png'))
    if (!blob) throw new Error(tr('The image could not be created.', 'No se pudo generar la imagen.'))
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}
