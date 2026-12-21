import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import { MAX_GOALS_PER_YEAR, applyGoalRefresh, mergeGoals, replaceGoal } from './goals'
import type { Goal } from './goals'

const UNDO_MS = 5000

export interface YearGoals {
  goals: Goal[]
  loaded: boolean
  loadError: boolean
  error: string | null
  pendingDelete: Goal | null
  savingIds: ReadonlySet<string>
  add: (text: string) => Promise<void>
  save: (id: string, text: string) => void
  remove: (goal: Goal) => void
  undo: () => void
  refresh: () => Promise<void>
  flush: () => Promise<void>
  retry: () => void
}

export function useYearGoals(year: number): YearGoals {
  const [goals, setGoals] = useState<Goal[]>([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Goal | null>(null)
  const pending = useRef<{ goal: Goal; timer: ReturnType<typeof setTimeout> } | null>(null)
  const sendingDeletes = useRef(new Map<string, { goal: Goal }>())
  const savingIds = useRef(new Set<string>())
  const [savingState, setSavingState] = useState<ReadonlySet<string>>(new Set())
  const localChanges = useRef<{
    added: Set<string>
    deleted: Set<string>
    edited: Set<string>
  } | null>(null)
  const settling = useRef(new Map<string, Promise<void>>())
  const refreshing = useRef(false)
  const mounted = useRef(true)

  const track = useCallback((id: string, work: Promise<void>): Promise<void> => {
    settling.current.set(id, work)
    return work.finally(() => {
      if (settling.current.get(id) === work) settling.current.delete(id)
    })
  }, [])

  const sendPendingDelete = useCallback((): Promise<void> => {
    const current = pending.current
    if (!current) return Promise.resolve()
    clearTimeout(current.timer)
    pending.current = null
    setPendingDelete(null)
    const id = current.goal.id
    sendingDeletes.current.set(id, current)
    const work = api
      .deleteGoal(year, id)
      .catch((e: Error) => {
        localChanges.current?.deleted.delete(id)
        if (!mounted.current) return
        setGoals((prev) => mergeGoals(prev, [current.goal]))
        setError(`Could not delete: ${e.message}`)
      })
      .finally(() => sendingDeletes.current.delete(id))
    return track(id, work)
  }, [year, track])

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    api
      .getGoals(year)
      .then((result) => {
        if (cancelled) return
        setGoals((prev) => mergeGoals(prev, result.goals))
        setLoaded(true)
        setLoadError(false)
      })
      .catch(() => {
        if (!cancelled) setLoadError(true)
      })
    return () => {
      cancelled = true
      sendPendingDelete()
    }
  }, [year, loadAttempt, sendPendingDelete])

  async function add(text: string): Promise<void> {
    try {
      let goal = await api.addGoal(year, text)
      const busy = settling.current.get(goal.id)
      if (busy) {
        await busy
        goal = await api.addGoal(year, text)
      }
      if (pending.current?.goal.id === goal.id) {
        clearTimeout(pending.current.timer)
        pending.current = null
        setPendingDelete(null)
      }
      localChanges.current?.deleted.delete(goal.id)
      localChanges.current?.added.add(goal.id)
      setGoals((prev) => mergeGoals(prev, [goal]))
      setError(null)
    } catch (e) {
      const message = (e as Error).message
      setError(
        message === 'API error: 409'
          ? `Could not add: ${year} already has ${MAX_GOALS_PER_YEAR} goals`
          : `Could not add: ${message}`
      )
      throw e
    }
  }

  function setSaving(id: string, saving: boolean) {
    if (saving) savingIds.current.add(id)
    else savingIds.current.delete(id)
    if (mounted.current) setSavingState(new Set(savingIds.current))
  }

  function deletingCopy(id: string): { goal: Goal } | undefined {
    return pending.current?.goal.id === id ? pending.current : sendingDeletes.current.get(id)
  }

  function save(id: string, text: string) {
    const previous = goals.find((g) => g.id === id)
    if (!previous) return
    localChanges.current?.edited.add(id)
    setGoals((prev) => replaceGoal(prev, { ...previous, text }))
    setSaving(id, true)
    const work = api
      .updateGoal(year, id, text)
      .then((saved) => {
        if (!mounted.current) return
        setGoals((prev) => replaceGoal(prev, saved))
        const deleting = deletingCopy(id)
        if (deleting) deleting.goal = saved
        setError(null)
      })
      .catch((e: Error) => {
        if (!mounted.current) return
        if (e.message === 'API error: 404') {
          localChanges.current?.deleted.add(id)
          setGoals((prev) => prev.filter((g) => g.id !== id))
          if (pending.current?.goal.id === id) {
            clearTimeout(pending.current.timer)
            pending.current = null
            setPendingDelete(null)
          }
          setError('Could not save: the goal no longer exists')
          return
        }
        setGoals((prev) => replaceGoal(prev, previous))
        const deleting = deletingCopy(id)
        if (deleting) deleting.goal = previous
        setError(`Could not save: ${e.message}`)
      })
      .finally(() => setSaving(id, false))
    void track(id, work)
  }

  function remove(goal: Goal) {
    sendPendingDelete()
    localChanges.current?.deleted.add(goal.id)
    setGoals((prev) => prev.filter((g) => g.id !== goal.id))
    pending.current = { goal, timer: setTimeout(sendPendingDelete, UNDO_MS) }
    setPendingDelete(goal)
  }

  function undo() {
    const current = pending.current
    if (!current) return
    clearTimeout(current.timer)
    pending.current = null
    setPendingDelete(null)
    localChanges.current?.deleted.delete(current.goal.id)
    setGoals((prev) => mergeGoals(prev, [current.goal]))
  }

  async function refresh(): Promise<void> {
    if (refreshing.current) return
    refreshing.current = true
    const deleted = new Set(sendingDeletes.current.keys())
    if (pending.current) deleted.add(pending.current.goal.id)
    const local = { added: new Set<string>(), deleted, edited: new Set(savingIds.current) }
    localChanges.current = local
    try {
      const result = await api.getGoals(year)
      if (!mounted.current) return
      setGoals((prev) => applyGoalRefresh(prev, result.goals, local))
      setLoaded(true)
      setLoadError(false)
    } catch {
      if (mounted.current) setError("Couldn't refresh goals.")
    } finally {
      refreshing.current = false
      localChanges.current = null
    }
  }

  function retry() {
    setLoadError(false)
    setLoadAttempt((n) => n + 1)
  }

  return {
    goals,
    loaded,
    loadError,
    error,
    pendingDelete,
    savingIds: savingState,
    add,
    save,
    remove,
    undo,
    refresh,
    flush: sendPendingDelete,
    retry,
  }
}
