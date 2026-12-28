import type { ReactNode } from 'react'
import type { NoteType } from '../notes'
import AddRowButton from './AddRowButton'

interface NoteSectionProps {
  type: NoteType
  title: string
  count: number
  addLabel: string
  addForm: ReactNode
  onStartAdding: () => void
  addButtonRef: (button: HTMLButtonElement | null) => void
  children: ReactNode
}

export default function NoteSection({
  type,
  title,
  count,
  addLabel,
  addForm,
  onStartAdding,
  addButtonRef,
  children,
}: NoteSectionProps) {
  const headingId = `section-${type}`
  return (
    <section aria-labelledby={headingId}>
      <div className="mb-2 flex items-baseline gap-2">
        <h2 id={headingId} className="text-sm font-semibold text-gray-700">
          {title}
        </h2>
        {count > 0 && (
          <span data-testid="section-count" className="text-sm text-gray-500">
            {count}
          </span>
        )}
      </div>
      <ul className="m-0 list-none overflow-hidden rounded-lg bg-white p-0 shadow-sm">
        {children}
        <li className={addForm ? 'px-4 py-2' : 'px-4'}>
          {addForm ?? (
            <AddRowButton label={addLabel} onClick={onStartAdding} buttonRef={addButtonRef} />
          )}
        </li>
      </ul>
    </section>
  )
}
