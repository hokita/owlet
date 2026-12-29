import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UNDO_MS, createPendingDelete } from './pendingDelete'

interface Item {
  id: string
}

const a: Item = { id: 'a' }
const b: Item = { id: 'b' }

function setup() {
  const flush = vi.fn<(item: Item) => Promise<void>>(() => Promise.resolve())
  const onChange = vi.fn()
  return { flush, onChange, pending: createPendingDelete<Item>({ flush, onChange }) }
}

describe('createPendingDelete', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('waits 5000 ms to undo', () => {
    expect(UNDO_MS).toBe(5000)
  })

  it('flushes the item after 5000 ms', () => {
    const { flush, onChange, pending } = setup()
    pending.start(a)
    expect(onChange).toHaveBeenLastCalledWith(a)
    vi.advanceTimersByTime(UNDO_MS - 1)
    expect(flush).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(flush).toHaveBeenCalledExactlyOnceWith(a)
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('cancel returns the item and never flushes it', () => {
    const { flush, onChange, pending } = setup()
    pending.start(a)
    expect(pending.cancel()).toBe(a)
    expect(onChange).toHaveBeenLastCalledWith(null)
    vi.advanceTimersByTime(UNDO_MS * 2)
    expect(flush).not.toHaveBeenCalled()
    expect(pending.cancel()).toBeNull()
  })

  it('starting a second delete flushes the first at once', () => {
    const { flush, onChange, pending } = setup()
    pending.start(a)
    pending.start(b)
    expect(flush).toHaveBeenCalledExactlyOnceWith(a)
    expect(onChange).toHaveBeenLastCalledWith(b)
    vi.advanceTimersByTime(UNDO_MS)
    expect(flush).toHaveBeenLastCalledWith(b)
    expect(flush).toHaveBeenCalledTimes(2)
  })

  it('flush sends the pending item now and only once', async () => {
    const { flush, pending } = setup()
    pending.start(a)
    await pending.flush()
    vi.advanceTimersByTime(UNDO_MS)
    expect(flush).toHaveBeenCalledExactlyOnceWith(a)
  })

  it('flush with nothing pending sends nothing', async () => {
    const { flush, pending } = setup()
    await pending.flush()
    expect(flush).not.toHaveBeenCalled()
  })

  it('replace swaps the pending item and keeps its timer', () => {
    const { flush, onChange, pending } = setup()
    const newer: Item = { id: 'a' }
    pending.start(a)
    vi.advanceTimersByTime(UNDO_MS - 1)
    pending.replace(newer)
    expect(onChange).toHaveBeenLastCalledWith(newer)
    vi.advanceTimersByTime(1)
    expect(flush).toHaveBeenCalledExactlyOnceWith(newer)
  })

  it('replace ignores an item that is not pending', () => {
    const { flush, onChange, pending } = setup()
    pending.replace(b)
    expect(onChange).not.toHaveBeenCalled()
    pending.start(a)
    pending.replace(b)
    expect(onChange).toHaveBeenLastCalledWith(a)
    vi.advanceTimersByTime(UNDO_MS)
    expect(flush).toHaveBeenCalledExactlyOnceWith(a)
  })

  it('isPending is true only for the pending id', () => {
    const { pending } = setup()
    expect(pending.isPending('a')).toBe(false)
    pending.start(a)
    expect(pending.isPending('a')).toBe(true)
    expect(pending.isPending('b')).toBe(false)
    pending.cancel()
    expect(pending.isPending('a')).toBe(false)
  })
})
