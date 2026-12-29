import type { ReactNode } from 'react'

interface LoadErrorAlertProps {
  message: ReactNode
  onRetry: () => void
  className: string
}

export default function LoadErrorAlert({ message, onRetry, className }: LoadErrorAlertProps) {
  return (
    <div
      role="alert"
      className={`${className} flex items-center justify-between gap-4 rounded-lg bg-red-50 py-1 pr-1 pl-4 text-sm text-red-700`}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 cursor-pointer rounded-lg px-4 font-semibold"
      >
        Retry
      </button>
    </div>
  )
}
