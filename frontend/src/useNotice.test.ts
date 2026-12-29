import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNotice } from './useNotice'

describe('useNotice', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('starts with no notice', () => {
    const { result } = renderHook(() => useNotice(1000))
    expect(result.current.notice).toBeNull()
  })

  it('clears the notice after the given ms', () => {
    const { result } = renderHook(() => useNotice(1000))
    act(() => result.current.show('Saved'))
    expect(result.current.notice).toBe('Saved')
    act(() => vi.advanceTimersByTime(999))
    expect(result.current.notice).toBe('Saved')
    act(() => vi.advanceTimersByTime(1))
    expect(result.current.notice).toBeNull()
  })

  it('a second show restarts the timer', () => {
    const { result } = renderHook(() => useNotice(1000))
    act(() => result.current.show('First'))
    act(() => vi.advanceTimersByTime(600))
    act(() => result.current.show('Second'))
    act(() => vi.advanceTimersByTime(600))
    expect(result.current.notice).toBe('Second')
    act(() => vi.advanceTimersByTime(400))
    expect(result.current.notice).toBeNull()
  })

  it('clear hides the notice and stops its timer', () => {
    const { result } = renderHook(() => useNotice(1000))
    act(() => result.current.show('Saved'))
    act(() => result.current.clear())
    expect(result.current.notice).toBeNull()
    act(() => result.current.show('Again'))
    act(() => vi.advanceTimersByTime(999))
    expect(result.current.notice).toBe('Again')
  })

  it('stops its timer on unmount', () => {
    const { result, unmount } = renderHook(() => useNotice(1000))
    act(() => result.current.show('Saved'))
    unmount()
    expect(vi.getTimerCount()).toBe(0)
  })
})
