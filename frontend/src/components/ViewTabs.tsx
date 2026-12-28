import type { MouseEvent, ReactNode } from 'react'
import { formatMonth, formatMonthName, goalsPath, monthPath } from '../month'
import type { YearMonth } from '../month'
import { PAGE_WIDTH } from '../layout'

interface ViewTabsProps {
  month: YearMonth
  goalsYear: number
  active: 'month' | 'goals'
  onSwitch: () => void
}

function isPlainClick(e: MouseEvent) {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
}

function Tab({
  href,
  current,
  onSwitch,
  children,
}: {
  href: string
  current: boolean
  onSwitch: () => void
  children: ReactNode
}) {
  function handleClick(e: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainClick(e)) return
    e.preventDefault()
    if (!current) onSwitch()
  }

  return (
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={handleClick}
      className={`flex min-h-11 items-center border-b-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-500 ${
        current ? 'border-gray-900 text-gray-900' : 'border-transparent text-gray-600'
      }`}
    >
      {children}
    </a>
  )
}

export default function ViewTabs({ month, goalsYear, active, onSwitch }: ViewTabsProps) {
  return (
    <nav aria-label="Month and goals" className={`mx-auto flex ${PAGE_WIDTH} gap-6 px-4`}>
      <Tab href={monthPath(month)} current={active === 'month'} onSwitch={onSwitch}>
        {month.year === goalsYear ? formatMonthName(month) : formatMonth(month)}
      </Tab>
      <Tab href={goalsPath(goalsYear)} current={active === 'goals'} onSwitch={onSwitch}>
        {goalsYear} goals
      </Tab>
    </nav>
  )
}
