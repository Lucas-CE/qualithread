// Keyboard adjustments that count as a single undo step: while arrows are pressed in a row the change is only shown
// (just like dragging with the mouse) and it is saved when the presses stop for a moment, when leaving the region or
// the segment, or when any other key is pressed (so ⌘Z undoes the whole burst, not the previous one).
import { useEffect, useState } from 'react'

/** Pause (ms) after the last key to consider the burst finished. */
export const BURST_IDLE_MS = 400

/** Burst of adjustments: keeps the last value, notifies so it can be shown and commits it only once at the end. */
export class KeyBurst<T> {
  private value: T | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly preview: (v: T | null) => void
  private commit: (v: T) => void
  private readonly idleMs: number
  constructor(preview: (v: T | null) => void, commit: (v: T) => void, idleMs = BURST_IDLE_MS) {
    this.preview = preview
    this.commit = commit
    this.idleMs = idleMs
  }

  /** Changes what to do on commit (the component sets the version from its last render). */
  onCommit(commit: (v: T) => void): void {
    this.commit = commit
  }

  /** Current value (null if there is no burst). */
  get current(): T | null {
    return this.value
  }

  /** One more adjustment: it is shown and the wait restarts. */
  push(v: T): void {
    this.value = v
    this.preview(v)
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), this.idleMs)
  }

  /** Ends the burst now and saves it (if there was one). */
  flush(): void {
    clearTimeout(this.timer)
    this.timer = undefined
    const v = this.value
    this.value = null
    if (v !== null) {
      this.commit(v)
      this.preview(null)
    }
  }

  /** Discards the burst without saving (Esc). Returns whether there was anything to discard. */
  cancel(): boolean {
    clearTimeout(this.timer)
    this.timer = undefined
    const had = this.value !== null
    this.value = null
    if (had) this.preview(null)
    return had
  }
}

/** KeyBurst for a component: the current value as state, and the burst saved on unmount. */
export function useKeyBurst<T>(onCommit: (v: T) => void, idleMs = BURST_IDLE_MS): [T | null, KeyBurst<T>] {
  const [shown, setShown] = useState<T | null>(null)
  const [burst] = useState(() => new KeyBurst<T>(setShown, onCommit, idleMs))
  useEffect(() => {
    burst.onCommit(onCommit)
  })
  useEffect(() => () => burst.flush(), [burst])
  return [shown, burst]
}
