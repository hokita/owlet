export default function SwipeDeleteLayer({ offset }: { offset: number }) {
  if (offset === 0) return null
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-end bg-red-600 px-4 text-sm font-medium text-white"
    >
      Delete
    </div>
  )
}
