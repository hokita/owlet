import type { LucideIcon } from 'lucide-react'

interface Chip<T extends string> {
  value: T
  label: string
  icon?: LucideIcon
}

interface ChipGroupProps<T extends string> {
  label: string
  chips: Chip<T>[]
  selected: T | null
  onSelect: (value: T) => void
}

export default function ChipGroup<T extends string>({
  label,
  chips,
  selected,
  onSelect,
}: ChipGroupProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {chips.map(({ value, label: chipLabel, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={selected === value}
          onClick={() => onSelect(value)}
          className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-sm ${
            selected === value
              ? 'border-gray-900 bg-gray-900 text-white'
              : 'border-gray-300 bg-white text-gray-700'
          }`}
        >
          {Icon && <Icon aria-hidden="true" className="size-4" />}
          {chipLabel}
        </button>
      ))}
    </div>
  )
}
