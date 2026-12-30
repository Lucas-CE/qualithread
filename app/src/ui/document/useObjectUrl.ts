import { useEffect, useState } from 'react'
import type { Archive, FileRef } from '../../qdpx/model.ts'
import { mimeFor } from '../helpers.ts'

/**
 * Temporary URL (blob:) to show a project file; it is released on unmount or when the file changes. Only the URL of
 * the requested file is returned: when going from one document to another, the URL of the previous one (already
 * released), which the player would try to load, is never returned, not even for an instant.
 */
export function useObjectUrl(archive: Archive, file: FileRef | undefined): string | undefined {
  const [state, setState] = useState<{ entry: string; url: string } | undefined>()
  const entry = file?.zipEntry && file.status === 'ok' ? file.zipEntry : undefined
  useEffect(() => {
    if (!entry) return
    let revoked = false
    let u: string | undefined
    archive.read(entry).then((bytes) => {
      if (revoked) return
      u = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeFor(entry) }))
      setState({ entry, url: u })
    })
    return () => {
      revoked = true
      if (u) URL.revokeObjectURL(u)
    }
  }, [archive, entry])
  return entry && state?.entry === entry ? state.url : undefined
}
