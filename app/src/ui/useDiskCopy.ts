// Tracks a project's work without a copy on disk (in this browser), for the reminder.

import { useEffect, useRef, useState } from 'react'
import type { Project } from '../qdpx/model.ts'
import { loadDiskCopy, noteChange, noteCopy, pendingLabel, reminderDue, saveDiskCopy, snooze } from '../store/diskCopy.ts'

export interface DiskCopyApi {
  due: boolean
  /** "from today", "since yesterday", "since December 14" */
  pending?: string
  /** a complete, verified copy was downloaded */
  saved: () => void
  later: () => void
}

/** Tracks the work without a copy on disk of this project (in this browser). */
export function useDiskCopy(projectId: string, project: Project): DiskCopyApi {
  const [now, setNow] = useState(() => Date.now())
  const opened = useRef(project)

  // Any change after opening (undo too) is work that is not in a copy yet.
  useEffect(() => {
    if (project === opened.current) return
    const s = loadDiskCopy(projectId)
    const next = noteChange(s, Date.now())
    if (next !== s) saveDiskCopy(projectId, next)
  }, [project, projectId])

  // The reminder depends on the clock: it is checked again every minute.
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(t)
  }, [])

  const s = loadDiskCopy(projectId)
  return {
    due: reminderDue(s, now),
    pending: s.pendingSince ? pendingLabel(s.pendingSince, now) : undefined,
    saved: () => {
      const t = Date.now()
      saveDiskCopy(projectId, noteCopy(t))
      setNow(t)
    },
    later: () => {
      const t = Date.now()
      saveDiskCopy(projectId, snooze(loadDiskCopy(projectId), t))
      setNow(t)
    },
  }
}

