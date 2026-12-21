import { useRef, useState } from 'react'
import type { TouchEvent } from 'react'

const DELETE_THRESHOLD = 100

export function useSwipeToDelete(onDelete: () => void, enabled = true) {
  const [offset, setOffset] = useState(0)
  const start = useRef<{ x: number; y: number } | null>(null)
  const direction = useRef<'horizontal' | 'vertical' | null>(null)
  const moved = useRef(false)

  function onTouchStart(e: TouchEvent) {
    if (!enabled) return
    const t = e.touches[0]
    start.current = { x: t.clientX, y: t.clientY }
    direction.current = null
    moved.current = false
  }

  function onTouchMove(e: TouchEvent) {
    if (!start.current) return
    const t = e.touches[0]
    const dx = t.clientX - start.current.x
    const dy = t.clientY - start.current.y
    if (direction.current === null && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
      direction.current = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical'
      moved.current = true
    }
    if (direction.current === 'horizontal') setOffset(Math.min(0, dx))
  }

  function onTouchCancel() {
    start.current = null
    direction.current = null
    setOffset(0)
  }

  function onTouchEnd() {
    const shouldDelete = direction.current === 'horizontal' && offset <= -DELETE_THRESHOLD
    onTouchCancel()
    if (shouldDelete) onDelete()
  }

  return {
    offset,
    handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel },
    dragged: () => moved.current,
  }
}
