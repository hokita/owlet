import { useEffect, useRef, useState } from 'react'

export function useManualRefresh(load: () => Promise<void>): {
  refreshing: boolean
  refresh: () => void
} {
  const [refreshing, setRefreshing] = useState(false)
  const inFlight = useRef(false)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  function refresh() {
    if (inFlight.current) return
    inFlight.current = true
    setRefreshing(true)
    void load().finally(() => {
      inFlight.current = false
      if (mounted.current) setRefreshing(false)
    })
  }

  return { refreshing, refresh }
}
