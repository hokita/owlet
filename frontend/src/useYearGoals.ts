import { useEffect, useSyncExternalStore } from 'react'
import { useGoalStores } from './goalStoresContext'
import type { YearGoalsState } from './goalsStore'
import type { Goal } from './goals'

export interface YearGoals extends YearGoalsState {
  add: (text: string) => Promise<void>
  save: (id: string, text: string) => void
  remove: (goal: Goal) => void
  undo: () => void
  refresh: () => Promise<void>
  flush: () => Promise<void>
  retry: () => void
}

export function useYearGoals(year: number): YearGoals {
  const store = useGoalStores().get(year)
  const state = useSyncExternalStore(store.subscribe, store.getState)

  useEffect(() => {
    void store.refresh()
  }, [store])

  return {
    ...state,
    add: store.add,
    save: store.save,
    remove: store.remove,
    undo: store.undo,
    refresh: store.refresh,
    flush: store.flush,
    retry: () => void store.refresh(),
  }
}
