interface ListSkeletonProps {
  label: string
  lists: number
  headings: boolean
}

export default function ListSkeleton({ label, lists, headings }: ListSkeletonProps) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: lists }, (_, index) => (
        <div key={index} className="mb-6">
          {headings && <div className="mb-2 h-4 w-16 rounded bg-gray-200" />}
          <div className="flex min-h-11 items-center rounded-xl bg-white px-4 shadow-sm">
            <span className="h-4 w-2/3 rounded bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  )
}
