// Editing session: the project in memory, undo/redo and automatic saving.
// Each command is applied on screen at once and saved in the background, in order.

import { useCallback, useEffect, useRef, useState } from 'react'
import { tr } from '../i18n.ts'
import type { Numbers, Project } from '../qdpx/model.ts'
import type { Db } from './db.ts'
import { numbersToSql, withNumbers } from './numbers.ts'
import { applyOps, opsToSql, type Command } from './ops.ts'

export type SaveStatus = { state: 'guardado'; at?: Date } | { state: 'guardando' } | { state: 'error'; message: string }

export interface Session {
  project: Project
  run: (cmd: Command | null) => void
  undo: () => void
  redo: () => void
  canUndo: string | undefined
  canRedo: string | undefined
  status: SaveStatus
  /** Waits until everything pending has been saved. */
  flush: () => Promise<void>
}

const MAX_UNDO = 200

/** The last thing being saved (from any session): the error screen waits for it before reloading. */
let lastSave: Promise<void> = Promise.resolve()
export function pendingSaves(): Promise<void> {
  return lastSave
}

export function useSession(db: Db, initial: Project): Session {
  const [project, setProject] = useState(initial)
  const current = useRef(initial)
  // The stacks live in refs (effects cannot go inside a setState: React repeats them in development).
  const undoStack = useRef<Command[]>([])
  const redoStack = useRef<Command[]>([])
  const [labels, setLabels] = useState<{ undo?: string; redo?: string }>({})
  const syncLabels = useCallback(() => setLabels({ undo: undoStack.current.at(-1)?.label, redo: redoStack.current.at(-1)?.label }), [])
  const [status, setStatus] = useState<SaveStatus>({ state: 'guardado' })
  const queue = useRef<Promise<void>>(Promise.resolve())
  const failed = useRef(false)

  const persist = useCallback(
    (ops: Command['do'], label: string, added: Numbers) => {
      const textOf = (sid: string) => current.current.sources[sid]?.text
      const stmts = [...opsToSql(ops, label, textOf), ...numbersToSql(added)]
      setStatus({ state: 'guardando' })
      queue.current = queue.current.then(async () => {
        if (failed.current) return
        try {
          await db.batch(stmts)
          setStatus({ state: 'guardado', at: new Date() })
        } catch (e) {
          // If a save fails, the following ones stop: the database would end up different from the screen.
          failed.current = true
          console.error(e)
          setStatus({ state: 'error', message: (e as Error).message })
        }
      })
      lastSave = queue.current
    },
    [db],
  )

  const apply = useCallback(
    (ops: Command['do'], label: string) => {
      const { project: next, added } = withNumbers(applyOps(current.current, ops), current.current)
      current.current = next
      setProject(next)
      persist(ops, label, added)
    },
    [persist],
  )

  const run = useCallback(
    (cmd: Command | null) => {
      if (!cmd || !cmd.do.length) return
      undoStack.current = [...undoStack.current.slice(-MAX_UNDO + 1), cmd]
      redoStack.current = []
      apply(cmd.do, cmd.label)
      syncLabels()
    },
    [apply, syncLabels],
  )

  const undo = useCallback(() => {
    const cmd = undoStack.current.at(-1)
    if (!cmd) return
    undoStack.current = undoStack.current.slice(0, -1)
    redoStack.current = [...redoStack.current, cmd]
    apply(cmd.undo, tr(`Undo: ${cmd.label}`, `Deshacer: ${cmd.label}`))
    syncLabels()
  }, [apply, syncLabels])

  const redo = useCallback(() => {
    const cmd = redoStack.current.at(-1)
    if (!cmd) return
    redoStack.current = redoStack.current.slice(0, -1)
    undoStack.current = [...undoStack.current, cmd]
    apply(cmd.do, tr(`Redo: ${cmd.label}`, `Rehacer: ${cmd.label}`))
    syncLabels()
  }, [apply, syncLabels])

  // Cmd/Ctrl+Z and Shift+Cmd/Ctrl+Z (or Ctrl+Y), except while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && !el.closest?.('[data-undo=project]') && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  // Warn before closing the tab if something is still unsaved.
  useEffect(() => {
    if (status.state !== 'guardando') return
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [status.state])

  return {
    project,
    run,
    undo,
    redo,
    canUndo: labels.undo,
    canRedo: labels.redo,
    status,
    flush: () => queue.current,
  }
}
