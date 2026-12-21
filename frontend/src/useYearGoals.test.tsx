import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi } = vi.hoisted(() => ({
  mockApi: { getGoals: vi.fn(), addGoal: vi.fn(), updateGoal: vi.fn(), deleteGoal: vi.fn() },
}))
vi.mock('./api', () => ({ api: mockApi }))

import { useYearGoals } from './useYearGoals'
import type { Goal } from './goals'

const run: Goal = { id: 'g1', text: 'Run', source: 'app', createdAt: '2026-12-01T00:00:00.000Z' }
const read: Goal = { id: 'g2', text: 'Read', source: 'api', createdAt: '2026-12-02T00:00:00.000Z' }

async function loaded(goals: Goal[] = [run, read]) {
  mockApi.getGoals.mockResolvedValue({ year: 2027, goals })
  const view = renderHook(() => useYearGoals(2027))
  await waitFor(() => expect(view.result.current.loaded).toBe(true))
  return view
}

beforeEach(() => {
  vi.clearAllMocks()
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
    const { result } = renderHook(() => useYearGoals(2027))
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

    it('sends a pending delete when unmounted', async () => {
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

    it('keeps an edit in flight', async () => {
      const { result } = await loaded()
      mockApi.updateGoal.mockReturnValue(new Promise(() => {}))
      act(() => result.current.save('g1', 'Run more'))
      await act(async () => result.current.refresh())
      expect(result.current.goals[0].text).toBe('Run more')
    })
  })
})
