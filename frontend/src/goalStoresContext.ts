import { createContext, useContext } from 'react'
import type { GoalStores } from './goalsStore'

export const GoalStoresContext = createContext<GoalStores | null>(null)

export function useGoalStores(): GoalStores {
  const stores = useContext(GoalStoresContext)
  if (!stores) throw new Error('useGoalStores must be used inside a GoalsProvider')
  return stores
}
