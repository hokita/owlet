import type { Goal } from '../goals'
import AgentBadge from './AgentBadge'
import GoalEditor from './GoalEditor'
import RowDeleteButton from './RowDeleteButton'
import SwipeRow from './SwipeRow'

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

  return (
    <SwipeRow testId="goal-row-content" enabled={!saving} onDelete={onDelete}>
      {(dragged) => (
        <>
          <button
            type="button"
            onClick={() => {
              if (!dragged()) onEdit()
            }}
            disabled={saving}
            aria-label={`Edit goal "${goal.text}"`}
            className="min-w-0 flex-1 cursor-pointer rounded-lg text-left text-base whitespace-pre-wrap wrap-anywhere focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            {goal.text}
          </button>
          {showSource && goal.source === 'api' && <AgentBadge />}
          <RowDeleteButton
            label={`Delete goal "${goal.text}"`}
            disabled={saving}
            onClick={onDelete}
          />
        </>
      )}
    </SwipeRow>
  )
}
