import type { Goal } from '../goals'
import { useSwipeToDelete } from '../useSwipeToDelete'
import SwipeDeleteLayer from './SwipeDeleteLayer'
import GoalEditor from './GoalEditor'

interface GoalRowProps {
  goal: Goal
  editing: boolean
  saving: boolean
  showSource: boolean
  onEdit: () => void
  onSave: (text: string) => void
  onCancel: () => void
  onDelete: () => void
}

export default function GoalRow({
  goal,
  editing,
  saving,
  showSource,
  onEdit,
  onSave,
  onCancel,
  onDelete,
}: GoalRowProps) {
  const swipe = useSwipeToDelete(onDelete, !saving)

  if (editing) {
    return (
      <li
        aria-current="true"
        className="border-b border-gray-100 bg-blue-50 px-4 py-2 last:border-b-0"
      >
        <GoalEditor
          label="Goal text"
          initial={goal.text}
          submitLabel="Save"
          onSubmit={onSave}
          onCancel={onCancel}
        />
      </li>
    )
  }

  function handleEditClick() {
    if (swipe.dragged()) return
    onEdit()
  }

  return (
    <li className="group relative overflow-hidden border-b border-gray-100 last:border-b-0">
      <SwipeDeleteLayer offset={swipe.offset} />
      <div
        data-testid="goal-row-content"
        {...swipe.handlers}
        style={{ transform: `translateX(${swipe.offset}px)` }}
        className={`relative flex min-h-11 items-start gap-2 bg-white px-4 py-2 touch-pan-y ${
          swipe.offset === 0
            ? 'transition-transform duration-200 motion-reduce:transition-none'
            : ''
        }`}
      >
        <button
          type="button"
          onClick={handleEditClick}
          disabled={saving}
          aria-label={`Edit goal "${goal.text}"`}
          className="min-w-0 flex-1 cursor-pointer rounded-lg text-left text-base whitespace-pre-wrap wrap-anywhere focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          {goal.text}
        </button>
        {showSource && goal.source === 'api' && (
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
          aria-label={`Delete goal "${goal.text}"`}
          className="shrink-0 cursor-pointer rounded-lg px-2 py-1 text-sm text-red-600 opacity-0 hover:bg-red-50 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:sr-only [@media(hover:none)]:focus:not-sr-only [@media(hover:none)]:focus:opacity-100"
        >
          Delete
        </button>
      </div>
    </li>
  )
}
