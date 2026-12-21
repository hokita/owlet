import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createGoalStores } from './goalsStore'
import { GoalStoresContext } from './goalStoresContext'

export default function GoalsProvider({ children }: { children: ReactNode }) {
  const [stores] = useState(createGoalStores)

  useEffect(
    () => () => {
      void stores.flushAll()
    },
    [stores]
  )

  return <GoalStoresContext.Provider value={stores}>{children}</GoalStoresContext.Provider>
}
