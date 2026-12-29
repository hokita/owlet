import type { ReactNode } from 'react'

interface BottomToastProps {
  bottom: number
  children: ReactNode
}

export default function BottomToast({ bottom, children }: BottomToastProps) {
  return (
    <div
      role="status"
      style={{ bottom }}
      className="fixed inset-x-0 z-20 flex justify-center px-4 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
    >
      {children}
    </div>
  )
}
