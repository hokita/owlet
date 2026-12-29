import { formatMonth } from '../month'
import type { YearMonth } from '../month'
import ErrorAlert from './ErrorAlert'
import LoadErrorAlert from './LoadErrorAlert'

interface MonthAlertsProps {
  month: YearMonth
  loadError: boolean
  refreshError: string | null
  error: string | null
  onRetry: () => void
}

export default function MonthAlerts({
  month,
  loadError,
  refreshError,
  error,
  onRetry,
}: MonthAlertsProps) {
  return (
    <>
      {loadError && (
        <LoadErrorAlert
          className="mb-4"
          message={<>Couldn&apos;t load notes for {formatMonth(month)}.</>}
          onRetry={onRetry}
        />
      )}

      {refreshError && <ErrorAlert className="mb-4" message={refreshError} />}

      {error && <ErrorAlert className="mb-4" message={error} />}
    </>
  )
}
