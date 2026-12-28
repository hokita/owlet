import { useRef, useSyncExternalStore } from 'react'
import { ChevronRight } from 'lucide-react'
import type { YearMonth } from '../month'
import Button from '../components/Button'
import GoalsPanel from '../components/GoalsPanel'
import { PAGE_WIDTH } from '../layout'
import PageHeader from '../components/PageHeader'
import PullIndicator from '../components/PullIndicator'
import ViewTabs from '../components/ViewTabs'
import { useGoalStores } from '../goalStoresContext'
import { useManualRefresh } from '../useManualRefresh'
import { usePullToRefresh } from '../usePullToRefresh'

interface GoalsPageProps {
  year: number
  from: YearMonth
  onOpenMonth: () => void
  onOpenGoals: (year: number) => void
}

export default function GoalsPage({ year, from, onOpenMonth, onOpenGoals }: GoalsPageProps) {
  const store = useGoalStores().get(year)
  const { loaded } = useSyncExternalStore(store.subscribe, store.getState)
  const mainRef = useRef<HTMLElement>(null)
  const { refreshing, refresh } = useManualRefresh(store.refresh)
  const pull = usePullToRefresh(mainRef, { onRefresh: refresh, enabled: loaded, refreshing })
  const plansNextYear = from.month === 12 && from.year === year

  return (
    <div className="min-h-dvh bg-gray-50 text-gray-900">
      <PageHeader
        title={String(year)}
        previousLabel="Previous year"
        nextLabel="Next year"
        onPrevious={() => onOpenGoals(year - 1)}
        onNext={() => onOpenGoals(year + 1)}
      >
        <ViewTabs month={from} goalsYear={year} active="goals" onSwitch={onOpenMonth} />
      </PageHeader>

      <main ref={mainRef} className={`mx-auto ${PAGE_WIDTH} px-4 pt-4 pb-16`}>
        <PullIndicator distance={pull.distance} state={pull.state} />
        <div className="max-w-2xl">
          <GoalsPanel year={year} />
          {plansNextYear && (
            <div className="mt-4 flex">
              <Button variant="secondary" type="button" onClick={() => onOpenGoals(year + 1)}>
                Plan {year + 1} goals
                <ChevronRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
