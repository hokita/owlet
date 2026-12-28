import type { ReactNode } from 'react'
import type { NoteType } from '../notes'
import AddRowButton from './AddRowButton'

interface NoteSectionProps {
  type: NoteType
  title: string
  addLabel: string
  addForm: ReactNode
  onStartAdding: () => void
  addButtonRef: (button: HTMLButtonElement | null) => void
  children: ReactNode
}

export default function NoteSection({
  type,
  title,
  addLabel,
  addForm,
  onStartAdding,
  addButtonRef,
  children,
}: NoteSectionProps) {
  const headingId = `section-${type}`
  return (
    <section aria-labelledby={headingId} className="mb-6">
      <h2 id={headingId} className="mb-2 text-sm font-semibold text-gray-700">
        {title}
      </h2>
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
