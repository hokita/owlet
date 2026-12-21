import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi } = vi.hoisted(() => ({
  mockApi: { getGoals: vi.fn(), addGoal: vi.fn(), updateGoal: vi.fn(), deleteGoal: vi.fn() },
}))
vi.mock('./api', () => ({ api: mockApi }))

import { useYearGoals } from './useYearGoals'
import GoalsProvider from './GoalsProvider'
import type { Goal } from './goals'

const run: Goal = { id: 'g1', text: 'Run', source: 'app', createdAt: '2026-12-01T00:00:00.000Z' }
const read: Goal = { id: 'g2', text: 'Read', source: 'api', createdAt: '2026-12-02T00:00:00.000Z' }

async function loaded(goals: Goal[] = [run, read]) {
  mockApi.getGoals.mockResolvedValue({ year: 2027, goals })
  const view = renderHook(() => useYearGoals(2027), { wrapper: GoalsProvider })
  await waitFor(() => expect(view.result.current.loaded).toBe(true))
  return view
}

beforeEach(() => {
  vi.resetAllMocks()
  mockApi.deleteGoal.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useYearGoals', () => {
  it('loads the goals of the year', async () => {
    const { result } = await loaded()
    expect(mockApi.getGoals).toHaveBeenCalledWith(2027)
    expect(result.current.goals).toEqual([run, read])
  })

  it('reports a failed load and retries', async () => {
    mockApi.getGoals.mockRejectedValueOnce(new Error('API error: 500'))
    const { result } = renderHook(() => useYearGoals(2027), { wrapper: GoalsProvider })
    await waitFor(() => expect(result.current.loadError).toBe(true))
    mockApi.getGoals.mockResolvedValue({ year: 2027, goals: [run] })
    act(() => result.current.retry())
    await waitFor(() => expect(result.current.goals).toEqual([run]))
    expect(result.current.loadError).toBe(false)
  })

  it('adds a goal', async () => {
    const { result } = await loaded([run])
    mockApi.addGoal.mockResolvedValue(read)
    await act(() => result.current.add('Read'))
    expect(mockApi.addGoal).toHaveBeenCalledWith(2027, 'Read')
    expect(result.current.goals).toEqual([run, read])
  })

  it('does not duplicate a goal the server already had', async () => {
    const { result } = await loaded([run])
    mockApi.addGoal.mockResolvedValue(run)
    await act(() => result.current.add('run'))
    expect(result.current.goals).toEqual([run])
  })

  describe('adding the text of a goal with a change in progress', () => {
    const fresh: Goal = {
      id: 'g3',
      text: 'Run',
      source: 'app',
      createdAt: '2026-12-03T00:00:00.000Z',
    }

    it('keeps the goal and cancels its unsent delete', async () => {
      const { result } = await loaded()
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      mockApi.addGoal.mockResolvedValue(run)
      await act(() => result.current.add('Run'))
      expect(result.current.pendingDelete).toBeNull()
      expect(result.current.goals).toEqual([run, read])
      act(() => vi.advanceTimersByTime(6000))
      expect(mockApi.deleteGoal).not.toHaveBeenCalled()
      expect(result.current.goals).toEqual([run, read])
    })

    it('waits for an in-flight delete and adds a fresh goal', async () => {
      const { result } = await loaded()
      let deleted: () => void = () => {}
      mockApi.deleteGoal.mockReturnValue(new Promise<void>((r) => (deleted = r)))
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      await act(async () => vi.advanceTimersByTime(5000))
      mockApi.addGoal.mockResolvedValueOnce(run).mockResolvedValueOnce(fresh)
      let adding: Promise<void> = Promise.resolve()
      act(() => {
        adding = result.current.add('Run')
      })
      await act(async () => {})
      expect(mockApi.addGoal).toHaveBeenCalledTimes(1)
      await act(async () => deleted())
      await act(() => adding)
      expect(mockApi.addGoal).toHaveBeenCalledTimes(2)
      expect(result.current.goals).toEqual([read, fresh])
    })

    it('waits for an in-flight save and adds again', async () => {
      const { result } = await loaded()
      let saved: (goal: Goal) => void = () => {}
      mockApi.updateGoal.mockReturnValue(new Promise((r) => (saved = r)))
      act(() => result.current.save('g1', 'Run more'))
      mockApi.addGoal.mockResolvedValueOnce(run).mockResolvedValueOnce(fresh)
      let adding: Promise<void> = Promise.resolve()
      act(() => {
        adding = result.current.add('Run')
      })
      await act(async () => {})
      expect(result.current.goals[0].text).toBe('Run more')
      await act(async () => saved({ ...run, text: 'Run more' }))
      await act(() => adding)
      expect(mockApi.addGoal).toHaveBeenCalledTimes(2)
      expect(result.current.goals).toEqual([{ ...run, text: 'Run more' }, read, fresh])
    })

    it('shows the goal again when it is added during a refresh after its delete', async () => {
      const { result } = await loaded()
      let refreshed: (value: unknown) => void = () => {}
      mockApi.getGoals.mockReturnValue(new Promise((r) => (refreshed = r)))
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      act(() => {
        void result.current.refresh()
      })
      mockApi.addGoal.mockResolvedValue(run)
      await act(() => result.current.add('Run'))
      await act(async () => refreshed({ year: 2027, goals: [run, read] }))
      expect(result.current.goals).toEqual([run, read])
    })
  })

  describe('a response never overwrites a local change made after its request started', () => {
    const fresh: Goal = {
      id: 'g3',
      text: 'Run',
      source: 'app',
      createdAt: '2026-12-03T00:00:00.000Z',
    }

    function deferred<T>() {
      let resolve: (value: T) => void = () => {}
      let reject: (e: Error) => void = () => {}
      const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    it('add: a duplicate response does not undo an edit that finished during the POST', async () => {
      const { result } = await loaded()
      const patch = deferred<Goal>()
      mockApi.updateGoal.mockReturnValue(patch.promise)
      act(() => result.current.save('g1', 'Run more'))
      const post = deferred<Goal>()
      mockApi.addGoal.mockReturnValueOnce(post.promise).mockResolvedValueOnce(fresh)
      let adding: Promise<void> = Promise.resolve()
      act(() => {
        adding = result.current.add('Run')
      })
      await act(async () => patch.resolve({ ...run, text: 'Run more' }))
      await act(async () => post.resolve(run))
      await act(() => adding)
      expect(mockApi.addGoal).toHaveBeenCalledTimes(2)
      expect(result.current.goals).toEqual([{ ...run, text: 'Run more' }, read, fresh])
    })

    it('add: a duplicate response does not bring back a goal deleted during the POST', async () => {
      const { result } = await loaded()
      const del = deferred<void>()
      mockApi.deleteGoal.mockReturnValue(del.promise)
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      await act(async () => vi.advanceTimersByTime(5000))
      vi.useRealTimers()
      const post = deferred<Goal>()
      mockApi.addGoal.mockReturnValueOnce(post.promise).mockResolvedValueOnce(fresh)
      let adding: Promise<void> = Promise.resolve()
      act(() => {
        adding = result.current.add('Run')
      })
      await act(async () => del.resolve())
      await act(async () => post.resolve(run))
      await act(() => adding)
      expect(result.current.goals).toEqual([read, fresh])
    })

    it('add: a goal undone during the POST is shown once', async () => {
      const { result } = await loaded()
      act(() => result.current.remove(run))
      const post = deferred<Goal>()
      mockApi.addGoal.mockReturnValueOnce(post.promise).mockResolvedValue(run)
      let adding: Promise<void> = Promise.resolve()
      act(() => {
        adding = result.current.add('Run')
      })
      act(() => result.current.undo())
      await act(async () => post.resolve(run))
      await act(() => adding)
      expect(result.current.goals).toEqual([run, read])
      expect(result.current.pendingDelete).toBeNull()
    })

    it('save: a PATCH result does not show a goal deleted during the PATCH', async () => {
      const { result } = await loaded()
      const patch = deferred<Goal>()
      mockApi.updateGoal.mockReturnValue(patch.promise)
      act(() => result.current.save('g1', 'Run more'))
      act(() => result.current.remove({ ...run, text: 'Run more' }))
      await act(async () => patch.resolve({ ...run, text: 'Run more (saved)' }))
      expect(result.current.goals).toEqual([read])
      act(() => result.current.undo())
      expect(result.current.goals).toEqual([{ ...run, text: 'Run more (saved)' }, read])
    })

    it('save: a failed PATCH does not show a goal deleted during the PATCH', async () => {
      const { result } = await loaded()
      const patch = deferred<Goal>()
      mockApi.updateGoal.mockReturnValue(patch.promise)
      act(() => result.current.save('g1', 'Run more'))
      act(() => result.current.remove({ ...run, text: 'Run more' }))
      await act(async () => patch.reject(new Error('API error: 500')))
      expect(result.current.goals).toEqual([read])
      act(() => result.current.undo())
      expect(result.current.goals).toEqual([run, read])
    })

    it('refresh: a GET does not bring back a goal a save found gone during the GET', async () => {
      const { result } = await loaded()
      const patch = deferred<Goal>()
      mockApi.updateGoal.mockReturnValue(patch.promise)
      act(() => result.current.save('g1', 'Run more'))
      const get = deferred<{ year: number; goals: Goal[] }>()
      mockApi.getGoals.mockReturnValue(get.promise)
      act(() => {
        void result.current.refresh()
      })
      await act(async () => patch.reject(new Error('API error: 404')))
      await act(async () => get.resolve({ year: 2027, goals: [run, read] }))
      expect(result.current.goals).toEqual([read])
    })
  })

  it('explains a full year and rethrows', async () => {
    const { result } = await loaded([run])
    mockApi.addGoal.mockRejectedValue(new Error('API error: 409'))
    await act(async () => {
      await expect(result.current.add('More')).rejects.toThrow('API error: 409')
    })
    expect(result.current.error).toBe('Could not add: 2027 already has 20 goals')
  })

  it('saves an edit at once and keeps the server copy', async () => {
    const { result } = await loaded()
    let resolve: (goal: Goal) => void = () => {}
    mockApi.updateGoal.mockReturnValue(new Promise((r) => (resolve = r)))
    act(() => result.current.save('g1', 'Run more'))
    expect(result.current.goals[0].text).toBe('Run more')
    expect(mockApi.updateGoal).toHaveBeenCalledWith(2027, 'g1', 'Run more')
    await act(async () => resolve({ ...run, text: 'Run more' }))
    expect(result.current.goals[0]).toEqual({ ...run, text: 'Run more' })
  })

  it('marks a goal as saving until its save finishes', async () => {
    const { result } = await loaded()
    let resolve: (goal: Goal) => void = () => {}
    mockApi.updateGoal.mockReturnValue(new Promise((r) => (resolve = r)))
    act(() => result.current.save('g1', 'Run more'))
    expect(result.current.savingIds.has('g1')).toBe(true)
    expect(result.current.savingIds.has('g2')).toBe(false)
    await act(async () => resolve({ ...run, text: 'Run more' }))
    expect(result.current.savingIds.has('g1')).toBe(false)
  })

  it('clears the saving mark when a save fails', async () => {
    const { result } = await loaded()
    mockApi.updateGoal.mockRejectedValue(new Error('API error: 500'))
    await act(async () => result.current.save('g1', 'Run more'))
    expect(result.current.savingIds.has('g1')).toBe(false)
  })

  it('puts the old text back when a save fails', async () => {
    const { result } = await loaded()
    mockApi.updateGoal.mockRejectedValue(new Error('API error: 500'))
    await act(async () => result.current.save('g1', 'Run more'))
    expect(result.current.goals[0]).toEqual(run)
    expect(result.current.error).toBe('Could not save: API error: 500')
  })

  it('drops a goal that no longer exists when saving', async () => {
    const { result } = await loaded()
    mockApi.updateGoal.mockRejectedValue(new Error('API error: 404'))
    await act(async () => result.current.save('g1', 'Run more'))
    expect(result.current.goals).toEqual([read])
    expect(result.current.error).toBe('Could not save: the goal no longer exists')
  })

  it('a save that finds the goal gone also drops its pending delete', async () => {
    const { result } = await loaded()
    let fail: (e: Error) => void = () => {}
    mockApi.updateGoal.mockReturnValue(new Promise((_r, reject) => (fail = reject)))
    vi.useFakeTimers()
    act(() => result.current.save('g1', 'Run more'))
    act(() => result.current.remove({ ...run, text: 'Run more' }))
    await act(async () => fail(new Error('API error: 404')))
    expect(result.current.pendingDelete).toBeNull()
    act(() => result.current.undo())
    expect(result.current.goals).toEqual([read])
    act(() => vi.advanceTimersByTime(6000))
    expect(mockApi.deleteGoal).not.toHaveBeenCalled()
  })

  it('restores the saved text when a delete sent during the save fails', async () => {
    const { result } = await loaded()
    let saved: (goal: Goal) => void = () => {}
    mockApi.updateGoal.mockReturnValue(new Promise((r) => (saved = r)))
    let failDelete: (e: Error) => void = () => {}
    mockApi.deleteGoal.mockReturnValue(new Promise<void>((_r, reject) => (failDelete = reject)))
    vi.useFakeTimers()
    act(() => result.current.save('g1', 'Run more'))
    act(() => result.current.remove({ ...run, text: 'Run more' }))
    await act(async () => vi.advanceTimersByTime(5000))
    expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
    await act(async () => saved({ ...run, text: 'Run more (saved)' }))
    await act(async () => failDelete(new Error('API error: 500')))
    expect(result.current.goals).toEqual([{ ...run, text: 'Run more (saved)' }, read])
  })

  describe('delete', () => {
    it('hides the goal and deletes it after 5 seconds', async () => {
      const { result } = await loaded()
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      expect(result.current.goals).toEqual([read])
      expect(result.current.pendingDelete).toEqual(run)
      act(() => vi.advanceTimersByTime(4999))
      expect(mockApi.deleteGoal).not.toHaveBeenCalled()
      await act(async () => vi.advanceTimersByTime(1))
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      expect(result.current.pendingDelete).toBeNull()
    })

    it('undo brings the goal back and sends nothing', async () => {
      const { result } = await loaded()
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      act(() => result.current.undo())
      expect(result.current.goals).toEqual([run, read])
      act(() => vi.advanceTimersByTime(10_000))
      expect(mockApi.deleteGoal).not.toHaveBeenCalled()
    })

    it('a second delete sends the first at once', async () => {
      const { result } = await loaded()
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      await act(async () => result.current.remove(read))
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      expect(result.current.pendingDelete).toEqual(read)
    })

    it('flush sends a pending delete at once and resolves when it is done', async () => {
      const { result } = await loaded()
      let finish: () => void = () => {}
      mockApi.deleteGoal.mockReturnValue(new Promise<void>((r) => (finish = r)))
      act(() => result.current.remove(run))
      let flushed = false
      act(() => {
        void result.current.flush().then(() => (flushed = true))
      })
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      expect(flushed).toBe(false)
      await act(async () => finish())
      expect(flushed).toBe(true)
      expect(result.current.pendingDelete).toBeNull()
    })

    it('flush resolves at once with nothing pending', async () => {
      const { result } = await loaded()
      await act(() => result.current.flush())
      expect(mockApi.deleteGoal).not.toHaveBeenCalled()
    })

    it('sends a pending delete at once when the provider goes away', async () => {
      const { result, unmount } = await loaded()
      act(() => result.current.remove(run))
      unmount()
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
    })

    it('restores the goal when the delete fails', async () => {
      const { result } = await loaded()
      mockApi.deleteGoal.mockRejectedValue(new Error('API error: 500'))
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      await act(async () => vi.advanceTimersByTime(5000))
      expect(result.current.goals).toEqual([run, read])
      expect(result.current.error).toBe('Could not delete: API error: 500')
    })
  })

  describe('refresh', () => {
    it('takes the server list', async () => {
      const { result } = await loaded([run])
      mockApi.getGoals.mockResolvedValue({ year: 2027, goals: [run, read] })
      await act(async () => result.current.refresh())
      expect(result.current.goals).toEqual([run, read])
    })

    it('drops goals deleted elsewhere', async () => {
      const { result } = await loaded()
      mockApi.getGoals.mockResolvedValue({ year: 2027, goals: [read] })
      await act(async () => result.current.refresh())
      expect(result.current.goals).toEqual([read])
    })

    it('keeps a pending delete hidden', async () => {
      const { result } = await loaded()
      act(() => result.current.remove(run))
      await act(async () => result.current.refresh())
      expect(result.current.goals).toEqual([read])
    })

    it('keeps a goal added while the refresh was in flight', async () => {
      const { result } = await loaded([run])
      let resolve: (value: unknown) => void = () => {}
      mockApi.getGoals.mockReturnValue(new Promise((r) => (resolve = r)))
      act(() => {
        void result.current.refresh()
      })
      mockApi.addGoal.mockResolvedValue(read)
      await act(() => result.current.add('Read'))
      await act(async () => resolve({ year: 2027, goals: [run] }))
      expect(result.current.goals).toEqual([run, read])
    })

    function deferGoals() {
      let resolve: (goals: Goal[]) => Promise<void> = async () => {}
      mockApi.getGoals.mockReturnValue(
        new Promise((r) => {
          resolve = (goals) => act(async () => r({ year: 2027, goals }))
        })
      )
      return { resolve: (goals: Goal[]) => resolve(goals) }
    }

    function startRefresh(result: { current: { refresh: () => Promise<void> } }) {
      act(() => {
        void result.current.refresh()
      })
    }

    it('keeps an edit that finished while the refresh was in flight', async () => {
      const { result } = await loaded()
      const stale = deferGoals()
      startRefresh(result)
      mockApi.updateGoal.mockResolvedValue({ ...run, text: 'Run more' })
      await act(async () => result.current.save('g1', 'Run more'))
      await stale.resolve([run, read])
      expect(result.current.goals[0].text).toBe('Run more')
    })

    it('keeps an edit that was in flight when the refresh started', async () => {
      const { result } = await loaded()
      let saved: (goal: Goal) => void = () => {}
      mockApi.updateGoal.mockReturnValue(new Promise((r) => (saved = r)))
      act(() => result.current.save('g1', 'Run more'))
      const stale = deferGoals()
      startRefresh(result)
      await act(async () => saved({ ...run, text: 'Run more' }))
      await stale.resolve([run, read])
      expect(result.current.goals[0].text).toBe('Run more')
    })

    it('keeps a goal hidden whose delete finished while the refresh was in flight', async () => {
      const { result } = await loaded()
      vi.useFakeTimers()
      const stale = deferGoals()
      startRefresh(result)
      act(() => result.current.remove(run))
      await act(async () => vi.advanceTimersByTime(5000))
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      await stale.resolve([run, read])
      expect(result.current.goals).toEqual([read])
    })

    it('keeps a goal hidden whose delete was being sent when the refresh started', async () => {
      const { result } = await loaded()
      let deleted: () => void = () => {}
      mockApi.deleteGoal.mockReturnValue(new Promise<void>((r) => (deleted = r)))
      vi.useFakeTimers()
      act(() => result.current.remove(run))
      await act(async () => vi.advanceTimersByTime(5000))
      const stale = deferGoals()
      startRefresh(result)
      await act(async () => deleted())
      await stale.resolve([run, read])
      expect(result.current.goals).toEqual([read])
    })

    it('shows a goal again when it is undone during the refresh', async () => {
      const { result } = await loaded()
      const stale = deferGoals()
      startRefresh(result)
      act(() => result.current.remove(run))
      act(() => result.current.undo())
      await stale.resolve([run, read])
      expect(result.current.goals).toEqual([run, read])
    })

    it('keeps an edit in flight', async () => {
      const { result } = await loaded()
      mockApi.updateGoal.mockReturnValue(new Promise(() => {}))
      act(() => result.current.save('g1', 'Run more'))
      await act(async () => result.current.refresh())
      expect(result.current.goals[0].text).toBe('Run more')
    })
  })
})
