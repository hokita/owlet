import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from './apiError'
import { useSectionAdds } from './useSectionAdds'

function deferred() {
  let resolve: () => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<void>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useSectionAdds', () => {
  it('starts every section empty', () => {
    const { result } = renderHook(() => useSectionAdds(vi.fn()))
    for (const type of ['event', 'learn', 'next'] as const) {
      expect(result.current.adds[type]).toEqual({ text: '', kind: null, sending: false })
    }
  })

  it('sends the trimmed text with the kind, then clears the section', async () => {
    const add = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useSectionAdds(add))
    act(() => result.current.update('event', { text: '  Zoo\nday 1  ', kind: 'outing' }))
    await act(() => result.current.submit('event'))
    expect(add).toHaveBeenCalledWith({ type: 'event', text: 'Zoo\nday 1', kind: 'outing' })
    expect(result.current.adds.event).toEqual({ text: '', kind: null, sending: false })
  })

  it('sends no kind key without a kind, or outside events', async () => {
    const add = vi.fn().mockResolvedValue(undefined)
    const { result } = renderHook(() => useSectionAdds(add))
    act(() => result.current.update('event', { text: 'Run' }))
    await act(() => result.current.submit('event'))
    act(() => result.current.update('learn', { text: 'Firestore', kind: 'work' }))
    await act(() => result.current.submit('learn'))
    expect(add.mock.calls).toEqual([
      [{ type: 'event', text: 'Run' }],
      [{ type: 'learn', text: 'Firestore' }],
    ])
  })

  it('ignores blank text', async () => {
    const add = vi.fn()
    const { result } = renderHook(() => useSectionAdds(add))
    act(() => result.current.update('event', { text: '   ' }))
    await act(() => result.current.submit('event'))
    expect(add).not.toHaveBeenCalled()
  })

  it('marks the section as sending and refuses a second send until it answers', async () => {
    const pending = deferred()
    const add = vi.fn(() => pending.promise)
    const { result } = renderHook(() => useSectionAdds(add))
    act(() => result.current.update('event', { text: 'Zoo' }))
    let first: Promise<void> = Promise.resolve()
    act(() => {
      first = result.current.submit('event')
    })
    expect(result.current.adds.event.sending).toBe(true)
    await act(() => result.current.submit('event'))
    expect(add).toHaveBeenCalledTimes(1)

    await act(async () => {
      pending.resolve()
      await first
    })
    expect(result.current.adds.event.sending).toBe(false)
  })

  it('keeps text and kind changed while sending', async () => {
    const pending = deferred()
    const { result } = renderHook(() => useSectionAdds(() => pending.promise))
    act(() => result.current.update('event', { text: 'Zoo', kind: 'outing' }))
    let sent: Promise<void> = Promise.resolve()
    act(() => {
      sent = result.current.submit('event')
    })
    act(() => result.current.update('event', { text: 'Zoo trip', kind: 'family' }))
    await act(async () => {
      pending.resolve()
      await sent
    })
    expect(result.current.adds.event).toEqual({ text: 'Zoo trip', kind: 'family', sending: false })
  })

  it.each([
    ['rejects', () => Promise.reject(new ApiError(500))],
    [
      'throws',
      () => {
        throw new Error('boom')
      },
    ],
  ])('keeps text and kind when the add %s', async (_, add) => {
    const { result } = renderHook(() => useSectionAdds(vi.fn(add)))
    act(() => result.current.update('event', { text: 'Zoo', kind: 'outing' }))
    await act(() => result.current.submit('event'))
    expect(result.current.adds.event).toEqual({ text: 'Zoo', kind: 'outing', sending: false })
  })

  it('clear drops text and kind but not a send in flight', () => {
    const { result } = renderHook(() => useSectionAdds(() => new Promise(() => {})))
    act(() => result.current.update('event', { text: 'Zoo', kind: 'outing' }))
    act(() => {
      void result.current.submit('event')
    })
    act(() => result.current.clear('event'))
    expect(result.current.adds.event).toEqual({ text: '', kind: null, sending: true })
  })
})
