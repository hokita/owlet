import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { PAGE_WIDTH } from '../layout'

interface PageHeaderProps {
  title: string
  previousLabel: string
  nextLabel: string
  onPrevious: () => void
  onNext: () => void
  children: ReactNode
}

const ARROW_CLASSES =
  'flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-gray-600'

export default function PageHeader({
  title,
  previousLabel,
  nextLabel,
  onPrevious,
  onNext,
  children,
}: PageHeaderProps) {
  return (
    <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div
        className={`mx-auto flex ${PAGE_WIDTH} items-center justify-between px-2 lg:justify-start lg:gap-6`}
      >
        <p className="m-0 pl-2 text-lg font-bold">owlet</p>
        <div className="flex items-center">
          <button
            type="button"
            aria-label={previousLabel}
            onClick={onPrevious}
            className={ARROW_CLASSES}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <h1 className="m-0 text-lg font-semibold">{title}</h1>
          <button type="button" aria-label={nextLabel} onClick={onNext} className={ARROW_CLASSES}>
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
      {children}
    </header>
  )
}
