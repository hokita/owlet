import type { PullState } from '../usePullToRefresh'

const REFRESHING_HEIGHT = 48

export default function PullIndicator({ distance, state }: { distance: number; state: PullState }) {
  return (
    <div
      aria-live="polite"
      style={{ height: state === 'refreshing' ? REFRESHING_HEIGHT : distance }}
      className={`flex items-center justify-center gap-2 overflow-hidden text-sm text-gray-500 ${
        state === 'pulling' || state === 'armed'
          ? ''
          : 'transition-[height] duration-200 motion-reduce:transition-none'
      }`}
    >
      {state === 'pulling' && 'Pull to refresh'}
      {state === 'armed' && 'Release to refresh'}
      {state === 'refreshing' && (
        <>
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full motion-reduce:animate-none border-2 border-gray-300 border-t-gray-600"
          />
          Refreshing…
        </>
      )}
    </div>
  )
}
