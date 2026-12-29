import { useCallback, useEffect, useRef, useState } from 'react'

export function useNotice(ms: number): {
  notice: string | null
  show: (message: string) => void
  clear: () => void
} {
  const [notice, setNotice] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stopTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }, [])

  const show = useCallback(
    (message: string) => {
      stopTimer()
      setNotice(message)
      timer.current = setTimeout(() => setNotice(null), ms)
    },
    [ms, stopTimer]
  )

  const clear = useCallback(() => {
    stopTimer()
    setNotice(null)
  }, [stopTimer])

  useEffect(() => stopTimer, [stopTimer])

  return { notice, show, clear }
}
