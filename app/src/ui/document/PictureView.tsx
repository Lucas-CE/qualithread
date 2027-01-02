// Image with its regions: new ones are drawn by dragging (or with the N key, in the center of what is visible, and
// adjusted with the arrows before coding them) and the active one can be moved or adjusted.

import { useRef, useState } from 'react'
import { tr } from '../../i18n.ts'
import type { Anchor, Project, Selection } from '../../qdpx/model.ts'
import { codesOf, selectionColor } from '../helpers.ts'
import type { RegionDraft } from './PdfView.tsx'
import { keepSize, type Rect } from './pdfRegions.ts'
import { TouchMark } from './TouchMark.tsx'
import { newRegionRect, useNewRegionKey, useRegionDraw, visiblePart } from './regionDraw.ts'
import { RegionEditor } from './RegionEditor.tsx'

export function PictureWithRegions({
  url,
  sels,
  p,
  activeId,
  onPick,
  pending,
  onDraw,
  onEdit,
}: {
  url?: string
  sels: Selection[]
  p: Project
  activeId?: string
  onPick: (id: string) => void
  pending?: Extract<Anchor, { kind: 'picture' }>
  onDraw: (d: RegionDraft) => void
  onEdit: (id: string, anchor: Extract<Anchor, { kind: 'picture' }>) => void
}) {
  const [size, setSize] = useState<{ w: number; h: number }>()
  const boxRef = useRef<HTMLDivElement>(null)
  /** a finger draws instead of scrolling */
  const [armed, setArmed] = useState(false)
  /** new region made with the keyboard, in fractions of the image (n: counter, to give it the focus each time) */
  const [keyDraft, setKeyDraft] = useState<{ rect: Rect; n: number } | null>(null)
  // Screen pixels → pixels of the original image (REFI-QDA: top left corner → bottom right). Used by dragging and by
  // Enter on the new keyboard region, so both end the same way.
  const finishDraw = (r: Rect, screen: DOMRect, kb?: boolean) => {
    const box = boxRef.current
    if (!size || !box) return
    const kx = size.w / box.clientWidth
    const ky = size.h / box.clientHeight
    setKeyDraft(null)
    setArmed(false)
    onDraw({
      anchor: {
        kind: 'picture',
        x1: Math.max(0, Math.floor(r.left * kx)),
        y1: Math.max(0, Math.floor(r.top * ky)),
        x2: Math.min(size.w, Math.ceil((r.left + r.width) * kx)),
        y2: Math.min(size.h, Math.ceil((r.top + r.height) * ky)),
      },
      text: '',
      screen,
      kb,
    })
  }
  const { handlers, live } = useRegionDraw((r, screen) => finishDraw(r, screen), armed && !pending)
  // N key: new region in the center of the visible part of the image (not while another one is being coded).
  useNewRegionKey(() => {
    const box = boxRef.current
    if (!box) return
    const rect = newRegionRect({ width: box.clientWidth, height: box.clientHeight }, visiblePart(box))
    if (rect) setKeyDraft((d) => ({ rect, n: (d?.n ?? 0) + 1 }))
  }, !!url && !!size && !pending)
  const enterKeyDraft = (f: Rect) => {
    const box = boxRef.current
    if (!box) return
    const W = box.clientWidth
    const H = box.clientHeight
    const r = { left: f.left * W, top: f.top * H, width: f.width * W, height: f.height * H }
    const b = box.getBoundingClientRect()
    finishDraw(r, new DOMRect(b.left + r.left, b.top + r.top, r.width, r.height), true)
  }
  if (!url) return null
  const pct = (a: { x1: number; y1: number; x2: number; y2: number }, s: { w: number; h: number }) => ({
    left: `${(Math.min(a.x1, a.x2) / s.w) * 100}%`,
    top: `${(Math.min(a.y1, a.y2) / s.h) * 100}%`,
    width: `${(Math.abs(a.x2 - a.x1) / s.w) * 100}%`,
    height: `${(Math.abs(a.y2 - a.y1) / s.h) * 100}%`,
  })
  return (
    <>
      <p className="hint keys">
        {keyDraft ? (
          tr(
            <>
              New region: the arrows move it and Option/Alt + arrows change its size (Shift: by 10) · <kbd>Enter</kbd> code · <kbd>Esc</kbd> discard
            </>,
            <>
              Región nueva: las flechas la mueven y Opción/Alt + flechas cambian su tamaño (Mayús: de a 10) · <kbd>Enter</kbd> codificar · <kbd>Esc</kbd>{' '}
              descartar
            </>,
          )
        ) : (
          <>
            {tr(
              <>
                Drag on the image, or press <kbd>N</kbd>, to mark a region.
              </>,
              <>
                Arrastra sobre la imagen, o pulsa <kbd>N</kbd>, para marcar una región.
              </>,
            )}
            {activeId && sels.some((s) => s.id === activeId) && tr(' With the region selected, the arrows move it and Option/Alt + arrows change its size.', ' Con la región elegida, las flechas la mueven y Opción/Alt + flechas cambian su tamaño.')}
          </>
        )}
      </p>
      <TouchMark armed={armed && !pending} onChange={setArmed} />
      <div className={`picture drawable${armed && !pending ? ' armed' : ''}`} ref={boxRef} {...handlers}>
        <img src={url} alt="" draggable={false} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
        {size &&
          sels.map((s) => {
            const a = s.anchor
            if (a.kind !== 'picture') return null
            const title = [s.name, codesOf(p, s).map((c) => c.name).join(', ')].filter(Boolean).join(' — ')
            if (s.id === activeId) {
              const W = size.w
              const H = size.h
              return (
                <RegionEditor
                  key={s.id}
                  selId={s.id}
                  frac={{ left: Math.min(a.x1, a.x2) / W, top: Math.min(a.y1, a.y2) / H, width: Math.abs(a.x2 - a.x1) / W, height: Math.abs(a.y2 - a.y1) / H }}
                  unit={{ x: 1 / W, y: 1 / H }}
                  color={selectionColor(p, s)}
                  name={s.name}
                  title={title}
                  tag={codesOf(p, s).map((c) => c.name).join(' · ') || undefined}
                  onCommit={(f, mode) => {
                    // Fractions → pixels of the original image, to the nearest integer; moving does not change the
                    // size.
                    let next = {
                      kind: 'picture' as const,
                      x1: Math.max(0, Math.round(f.left * W)),
                      y1: Math.max(0, Math.round(f.top * H)),
                      x2: Math.min(W, Math.round((f.left + f.width) * W)),
                      y2: Math.min(H, Math.round((f.top + f.height) * H)),
                    }
                    if (mode === 'move') next = keepSize({ ...a, x1: Math.min(a.x1, a.x2), y1: Math.min(a.y1, a.y2), x2: Math.max(a.x1, a.x2), y2: Math.max(a.y1, a.y2) }, next)
                    onEdit(s.id, next)
                  }}
                />
              )
            }
            return (
              <button
                key={s.id}
                data-sel={s.id}
                className="region"
                style={{ ...pct(a, size), ['--c' as string]: selectionColor(p, s) }}
                onClick={() => onPick(s.id)}
                title={title}
              />
            )
          })}
        {size && keyDraft && !live && (
          <RegionEditor
            key={`nueva-${keyDraft.n}`}
            selId="__region-nueva"
            frac={keyDraft.rect}
            unit={{ x: 1 / size.w, y: 1 / size.h }}
            color="var(--accent)"
            name=""
            title={tr('New region', 'Región nueva')}
            tag={tr('New · Enter: code', 'Nueva · Enter: codificar')}
            onCommit={(f) => setKeyDraft((d) => d && { ...d, rect: f })}
            draft={{ onEnter: enterKeyDraft, onCancel: () => setKeyDraft(null) }}
          />
        )}
        {live && <div className="region draft" style={{ ...live }} />}
        {!live && pending && size && <div className="region draft" style={pct(pending, size)} />}
      </div>
    </>
  )
}
