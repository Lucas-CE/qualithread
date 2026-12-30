// Files of the open project (images of the documents) within reach of any view, without passing them component by
// component: the quote cards use them to show the crop of an image region.

import { createContext, useContext, useEffect, useState } from 'react'
import type { Archive } from '../qdpx/model.ts'
import { mimeFor } from './helpers.ts'

/** Files of the open project (null outside a project). */
export const ArchiveContext = createContext<Archive | null>(null)

export interface LoadedImage {
  url: string
  width: number
  height: number
}

interface Entry {
  refs: number
  promise: Promise<LoadedImage>
}

// A single blob: URL per image, shared by all the cards that show it; it is released a while after the last one
// stops using it (so it does not reload when changing the filter or the code).
const cache = new WeakMap<Archive, Map<string, Entry>>()

function acquire(archive: Archive, entry: string): Promise<LoadedImage> {
  let byEntry = cache.get(archive)
  if (!byEntry) cache.set(archive, (byEntry = new Map()))
  let e = byEntry.get(entry)
  if (!e) {
    const promise = archive.read(entry).then(async (bytes) => {
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeFor(entry) }))
      const img = new Image()
      img.src = url
      await img.decode()
      return { url, width: img.naturalWidth, height: img.naturalHeight }
    })
    e = { refs: 0, promise }
    byEntry.set(entry, e)
  }
  e.refs++
  return e.promise
}

function release(archive: Archive, entry: string) {
  const byEntry = cache.get(archive)
  const e = byEntry?.get(entry)
  if (!byEntry || !e) return
  e.refs--
  setTimeout(() => {
    if (e.refs > 0 || byEntry.get(entry) !== e) return
    byEntry.delete(entry)
    e.promise.then((l) => URL.revokeObjectURL(l.url)).catch(() => {})
  }, 30_000)
}

/** An image of the open project (by its entry in the archive), with its real size; undefined while loading. */
export function useProjectImage(entry: string | undefined): LoadedImage | undefined {
  const archive = useContext(ArchiveContext)
  const [state, setState] = useState<{ entry: string; image: LoadedImage }>()
  useEffect(() => {
    if (!archive || !entry || !archive.has(entry)) return
    let live = true
    acquire(archive, entry)
      .then((image) => {
        if (live) setState({ entry, image })
      })
      .catch(() => {})
    return () => {
      live = false
      release(archive, entry)
    }
  }, [archive, entry])
  return entry && state?.entry === entry ? state.image : undefined
}
