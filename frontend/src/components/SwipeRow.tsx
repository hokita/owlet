import type { ReactNode } from 'react'
import { useSwipeToDelete } from '../useSwipeToDelete'
import SwipeDeleteLayer from './SwipeDeleteLayer'

interface SwipeRowProps {
  testId: string
  enabled: boolean
  onDelete: () => void
  children: (dragged: () => boolean) => ReactNode
}

export default function SwipeRow({ testId, enabled, onDelete, children }: SwipeRowProps) {
  const swipe = useSwipeToDelete(onDelete, enabled)
  const offset = swipe.offset

  return (
    <li className="group relative overflow-hidden border-b border-gray-100 last:border-b-0">
      <SwipeDeleteLayer offset={offset} />
      <div
        data-testid={testId}
        {...swipe.handlers}
        style={{ transform: `translateX(${offset}px)` }}
        className={`relative flex min-h-11 items-start gap-2 bg-white px-4 py-2 touch-pan-y ${offset === 0 ? 'transition-transform duration-200 motion-reduce:transition-none' : ''}`}
      >
        {children(swipe.dragged)}
      </div>
    </li>
  )
}
