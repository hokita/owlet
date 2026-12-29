export const UNDO_MS = 5000

export interface PendingDelete<T extends { id: string }> {
  start(item: T): void
  cancel(): T | null
  flush(): Promise<void>
  isPending(id: string): boolean
}

export function createPendingDelete<T extends { id: string }>(options: {
  flush: (item: T) => Promise<void>
  onChange: (item: T | null) => void
}): PendingDelete<T> {
  let pending: { item: T; timer: ReturnType<typeof setTimeout> } | null = null

  function cancel(): T | null {
    const current = pending
    if (!current) return null
    clearTimeout(current.timer)
    pending = null
    options.onChange(null)
    return current.item
  }

  function flush(): Promise<void> {
    const item = cancel()
    return item ? options.flush(item) : Promise.resolve()
  }

  function start(item: T): void {
    void flush()
    pending = { item, timer: setTimeout(flush, UNDO_MS) }
    options.onChange(item)
  }

  return {
    start,
    cancel,
    flush,
    isPending: (id) => pending?.item.id === id,
  }
}
