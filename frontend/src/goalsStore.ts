import { api } from './api'
import { errorMessage, isApiStatus } from './apiError'
import { MAX_GOALS_PER_YEAR } from './domain'
import { mergeGoals, replaceGoal } from './goals'
import type { Goal } from './goals'

const UNDO_MS = 5000

export interface YearGoalsState {
  goals: Goal[]
  loaded: boolean
  loadError: boolean
  error: string | null
  pendingDelete: Goal | null
  savingIds: ReadonlySet<string>
}

interface YearGoalsStore {
  getState: () => YearGoalsState
  subscribe: (listener: () => void) => () => void
  refresh: () => Promise<void>
  add: (text: string) => Promise<void>
  save: (id: string, text: string) => void
  remove: (goal: Goal) => void
  undo: () => void
  flush: () => Promise<void>
}

export interface GoalStores {
  get: (year: number) => YearGoalsStore
  flushAll: () => Promise<void>
}

function createYearGoalsStore(year: number): YearGoalsStore {
  let state: YearGoalsState = {
    goals: [],
    loaded: false,
    loadError: false,
    error: null,
    pendingDelete: null,
    savingIds: new Set(),
  }
  const listeners = new Set<() => void>()
  let pending: { goal: Goal; timer: ReturnType<typeof setTimeout> } | null = null
  const sendingDeletes = new Set<string>()
  const settling = new Map<string, Promise<void>>()
  const changedAt = new Map<string, number>()
  let clock = 0
  let refreshing = false

  function set(patch: Partial<YearGoalsState>) {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  function setGoals(update: (goals: Goal[]) => Goal[]) {
    set({ goals: update(state.goals) })
  }

  function setSaving(id: string, saving: boolean) {
    const next = new Set(state.savingIds)
    if (saving) next.add(id)
    else next.delete(id)
    set({ savingIds: next })
  }

  function touch(id: string) {
    clock += 1
    changedAt.set(id, clock)
  }

  function untouchedSince(id: string, since: number): boolean {
    return (changedAt.get(id) ?? 0) <= since
  }

  function writable(id: string, since: number): boolean {
    const settled = pending?.goal.id !== id && !sendingDeletes.has(id) && !state.savingIds.has(id)
    return settled && untouchedSince(id, since)
  }

  function track(id: string, work: Promise<void>): Promise<void> {
    settling.set(id, work)
    return work.finally(() => {
      if (settling.get(id) === work) settling.delete(id)
    })
  }

  function cancelPending() {
    if (!pending) return
    clearTimeout(pending.timer)
    pending = null
    set({ pendingDelete: null })
  }

  function flush(): Promise<void> {
    const current = pending
    if (!current) return Promise.resolve()
    cancelPending()
    const id = current.goal.id
    sendingDeletes.add(id)
    const work = api
      .deleteGoal(year, id)
      .then(() => touch(id))
      .catch((e: unknown) => {
        setGoals((goals) => mergeGoals(goals, [current.goal]))
        touch(id)
        set({ error: `Could not delete: ${errorMessage(e)}` })
      })
      .finally(() => sendingDeletes.delete(id))
    return track(id, work)
  }

  async function refresh(): Promise<void> {
    if (refreshing) return
    refreshing = true
    const since = clock
    try {
      const result = await api.getGoals(year)
      const incoming = result.goals.filter((g) => writable(g.id, since))
      const kept = state.goals.filter((g) => !writable(g.id, since))
      set({ goals: mergeGoals(kept, incoming), loaded: true, loadError: false })
    } catch {
      if (state.loaded) set({ error: "Couldn't refresh goals." })
      else set({ loadError: true })
    } finally {
      refreshing = false
    }
  }

  async function post(text: string): Promise<{ goal: Goal; since: number }> {
    const since = clock
    return { goal: await api.addGoal(year, text), since }
  }

  async function add(text: string): Promise<void> {
    try {
      let { goal, since } = await post(text)
      const deletedBeforeAdd = pending?.goal.id === goal.id && untouchedSince(goal.id, since)
      if (deletedBeforeAdd) {
        cancelPending()
      } else if (!writable(goal.id, since)) {
        await settling.get(goal.id)
        ;({ goal, since } = await post(text))
        if (!writable(goal.id, since)) return
      }
      touch(goal.id)
      setGoals((goals) => mergeGoals(goals, [goal]))
      set({ error: null })
    } catch (e) {
      set({
        error: isApiStatus(e, 409)
          ? `Could not add: ${year} already has ${MAX_GOALS_PER_YEAR} goals`
          : `Could not add: ${errorMessage(e)}`,
      })
      throw e
    }
  }

  function save(id: string, text: string) {
    const previous = state.goals.find((g) => g.id === id)
    if (!previous) return
    touch(id)
    setGoals((goals) => replaceGoal(goals, { ...previous, text }))
    setSaving(id, true)
    const work = api
      .updateGoal(year, id, text)
      .then((saved) => {
        setGoals((goals) => replaceGoal(goals, saved))
        touch(id)
        set({ error: null })
      })
      .catch((e: unknown) => {
        if (isApiStatus(e, 404)) {
          setGoals((goals) => goals.filter((g) => g.id !== id))
          touch(id)
          set({ error: 'Could not save: the goal no longer exists' })
          return
        }
        setGoals((goals) => replaceGoal(goals, previous))
        touch(id)
        set({ error: `Could not save: ${errorMessage(e)}` })
      })
      .finally(() => setSaving(id, false))
    void track(id, work)
  }

  function remove(goal: Goal) {
    if (state.savingIds.has(goal.id)) return
    void flush()
    touch(goal.id)
    setGoals((goals) => goals.filter((g) => g.id !== goal.id))
    pending = { goal, timer: setTimeout(flush, UNDO_MS) }
    set({ pendingDelete: goal })
  }

  function undo() {
    const current = pending
    if (!current) return
    cancelPending()
    touch(current.goal.id)
    setGoals((goals) => mergeGoals(goals, [current.goal]))
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    refresh,
    add,
    save,
    remove,
    undo,
    flush,
  }
}

export function createGoalStores(): GoalStores {
  const stores = new Map<number, YearGoalsStore>()
  return {
    get(year) {
      let store = stores.get(year)
      if (!store) {
        store = createYearGoalsStore(year)
        stores.set(year, store)
      }
      return store
    },
    async flushAll() {
      await Promise.all([...stores.values()].map((store) => store.flush()))
    },
  }
}
