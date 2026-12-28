import { useId } from 'react'
import { KINDS } from '../notes'
import type { Note } from '../notes'
import { useSwipeToDelete } from '../useSwipeToDelete'
import { KIND_ICONS } from './kindIcons'
import SwipeDeleteLayer from './SwipeDeleteLayer'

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
  const swipe = useSwipeToDelete(onDelete, !saving)
  const offset = swipe.offset
  const kind = note.type === 'event' && note.kind ? note.kind : null
  const KindIcon = kind ? KIND_ICONS[kind] : null
  const kindId = useId()

  function handleEditClick() {
    if (swipe.dragged()) return
    onEdit()
  }

  return (
    <li className="group relative overflow-hidden border-b border-gray-100 last:border-b-0">
      <SwipeDeleteLayer offset={offset} />
      <div
        data-testid="note-row-content"
        {...swipe.handlers}
        style={{ transform: `translateX(${offset}px)` }}
        className={`relative flex min-h-11 items-start gap-2 bg-white px-4 py-2 touch-pan-y ${offset === 0 ? 'transition-transform duration-200 motion-reduce:transition-none' : ''}`}
      >
        <button
          ref={editButtonRef}
          type="button"
          onClick={handleEditClick}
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
        {showSource && note.source === 'api' && (
          <span
            role="img"
            aria-label="Added by an agent"
            title="Added by an agent"
            className="shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs text-gray-600"
          >
            agent
          </span>
        )}
        <button
          type="button"
          onClick={onDelete}
          disabled={saving}
          aria-label={`Delete "${note.text}"`}
          className="shrink-0 cursor-pointer rounded-lg px-2 py-1 text-sm text-red-600 opacity-0 hover:bg-red-50 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:sr-only [@media(hover:none)]:focus:not-sr-only [@media(hover:none)]:focus:opacity-100"
        >
          Delete
        </button>
      </div>
    </li>
  )
}
