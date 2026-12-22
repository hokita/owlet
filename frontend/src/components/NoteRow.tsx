import { KINDS } from '../notes'
import type { Note } from '../notes'
import { useSwipeToDelete } from '../useSwipeToDelete'

interface NoteRowProps {
  note: Note
  onDelete: () => void
  onEdit: () => void
  editing: boolean
  saving: boolean
}

export default function NoteRow({ note, onDelete, onEdit, editing, saving }: NoteRowProps) {
  const swipe = useSwipeToDelete(onDelete, !saving)
  const offset = swipe.offset
  const kind = note.type === 'event' && note.kind ? KINDS[note.kind] : null

  function handleEditClick() {
    if (swipe.dragged()) return
    onEdit()
  }

  return (
    <li
      aria-current={editing ? 'true' : undefined}
      className="group relative overflow-hidden border-b border-gray-100 last:border-b-0"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-end bg-red-500 px-4 text-sm font-medium text-white"
      >
        Delete
      </div>
      <div
        data-testid="note-row-content"
        {...swipe.handlers}
        style={{ transform: `translateX(${offset}px)` }}
        className={`relative flex min-h-11 items-start gap-2 px-4 py-2 touch-pan-y ${
          editing ? 'bg-blue-50' : 'bg-white'
        } ${offset === 0 ? 'transition-transform duration-200' : ''}`}
      >
        <button
          type="button"
          onClick={handleEditClick}
          disabled={saving}
          aria-label={`Edit "${note.text}"`}
          className="min-w-0 flex-1 cursor-pointer rounded text-left text-base whitespace-pre-wrap wrap-anywhere focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {kind && (
            <>
              <span role="img" aria-label={kind.label}>
                {kind.emoji}
              </span>{' '}
            </>
          )}
          {note.text}
        </button>
        {note.source === 'api' && (
          <span
            role="img"
            aria-label="Added by an agent"
            title="Added by an agent"
            className="shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-xs text-gray-500"
          >
            agent
          </span>
        )}
        <button
          type="button"
          onClick={onDelete}
          disabled={saving}
          aria-label={`Delete "${note.text}"`}
          className="shrink-0 cursor-pointer rounded px-2 py-1 text-sm text-red-600 opacity-0 hover:bg-red-50 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:sr-only [@media(hover:none)]:focus:not-sr-only [@media(hover:none)]:focus:opacity-100"
        >
          Delete
        </button>
      </div>
    </li>
  )
}
