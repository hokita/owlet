interface ListSkeletonProps {
  label: string
  lists: number
  headings: boolean
  className?: string
}

export default function ListSkeleton({
  label,
  lists,
  headings,
  className = '',
}: ListSkeletonProps) {
  return (
    <div role="status" aria-label={label} className={`grid gap-6 ${className}`}>
      {Array.from({ length: lists }, (_, index) => (
        <div key={index}>
          {headings && <div className="mb-2 h-4 w-16 rounded-full bg-gray-200" />}
          <div className="flex min-h-11 items-center rounded-lg bg-white px-4 shadow-sm">
            <span className="h-4 w-2/3 rounded-full bg-gray-100" />
          </div>
        </div>
      ))}
    </div>
  )
}
