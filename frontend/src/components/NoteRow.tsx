import { useId } from 'react'
import { KINDS } from '../notes'
import type { Note } from '../notes'
import AgentBadge from './AgentBadge'
import { KIND_ICONS } from './kindIcons'
import RowDeleteButton from './RowDeleteButton'
import SwipeRow from './SwipeRow'

interface NoteRowProps {
  note: Note
  onDelete: () => void
  onEdit: () => void
  saving: boolean
  showSource: boolean
  editButtonRef?: (button: HTMLButtonElement | null) => void
}

export default function NoteRow({
  note,
  onDelete,
  onEdit,
  saving,
  showSource,
  editButtonRef,
}: NoteRowProps) {
  const kind = note.type === 'event' && note.kind ? note.kind : null
  const KindIcon = kind ? KIND_ICONS[kind] : null
  const kindId = useId()

  return (
    <SwipeRow testId="note-row-content" enabled={!saving} onDelete={onDelete}>
      {(dragged) => (
        <>
          <button
            ref={editButtonRef}
            type="button"
            onClick={() => {
              if (!dragged()) onEdit()
            }}
            disabled={saving}
            aria-label={`Edit "${note.text}"`}
            aria-describedby={KindIcon ? kindId : undefined}
            className="min-w-0 flex-1 cursor-pointer rounded-lg text-left text-base whitespace-pre-wrap wrap-anywhere focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {note.text}
            {kind && KindIcon && (
              <span id={kindId} className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
                <KindIcon aria-hidden="true" className="size-4" />
                {KINDS[kind].label}
              </span>
            )}
          </button>
          {showSource && note.source === 'api' && <AgentBadge />}
          <RowDeleteButton label={`Delete "${note.text}"`} disabled={saving} onClick={onDelete} />
        </>
      )}
    </SwipeRow>
  )
}
