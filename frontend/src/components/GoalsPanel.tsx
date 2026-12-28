import { useState } from 'react'
import { Bot } from 'lucide-react'
import { describeGoalSources } from '../noteSources'
import { useYearGoals } from '../useYearGoals'
import type { Goal } from '../goals'
import AddRowButton from './AddRowButton'
import GoalEditor from './GoalEditor'
import GoalRow from './GoalRow'
import ListSkeleton from './ListSkeleton'

function goalsHeading(year: number, loaded: boolean, count: number): string {
  if (!loaded) return `${year} goals`
  if (count === 0) return `No goals for ${year} yet`
  return `${count} ${count === 1 ? 'goal' : 'goals'} for ${year}`
}

export default function GoalsPanel({ year }: { year: number }) {
  const goals = useYearGoals(year)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const sources = describeGoalSources(goals.goals)

  function handleSave(goal: Goal, text: string) {
    setEditingId(null)
    if (text !== goal.text) goals.save(goal.id, text)
  }

  return (
    <section aria-label={`${year} goals`}>
      <h2 className="mb-2 text-base font-semibold text-gray-900">
        {goalsHeading(year, goals.loaded, goals.goals.length)}
      </h2>
      {goals.loaded && sources.line && (
        <p className="mb-2 flex items-center gap-2 text-sm text-gray-500">
          <Bot aria-hidden="true" className="size-4 shrink-0" />
          {sources.line}
        </p>
      )}

      {goals.loadError && (
        <div
          role="alert"
          className="mb-2 flex items-center justify-between gap-4 rounded-lg bg-red-50 py-1 pr-1 pl-4 text-sm text-red-700"
        >
          <span>Couldn&apos;t load {year} goals.</span>
          <button
            type="button"
            onClick={goals.retry}
            className="min-h-11 cursor-pointer rounded-lg px-4 font-semibold"
          >
            Retry
          </button>
        </div>
      )}
      {goals.error && (
        <p role="alert" className="mb-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
          {goals.error}
        </p>
      )}
      {!goals.loaded ? (
        !goals.loadError && <ListSkeleton label="Loading goals" lists={1} headings={false} />
      ) : (
        <>
          <ul className="m-0 list-none overflow-hidden rounded-lg bg-white p-0 shadow-sm">
            {goals.goals.map((goal) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                editing={editingId === goal.id}
                saving={goals.savingIds.has(goal.id)}
                showSource={sources.perRow}
                onEdit={() => setEditingId(goal.id)}
                onSave={(text) => handleSave(goal, text)}
                onCancel={() => setEditingId(null)}
                onDelete={() => goals.remove(goal)}
              />
            ))}
            {goals.pendingDelete && (
              <li
                role="status"
                className="flex min-h-11 items-center justify-between border-b border-gray-100 bg-gray-900 py-1 pr-1 pl-4 text-sm text-white"
              >
                <span>Goal deleted</span>
                <button
                  type="button"
                  onClick={goals.undo}
                  className="min-h-10 cursor-pointer rounded-lg px-4 font-semibold text-white underline"
                >
                  Undo
                </button>
              </li>
            )}
            <li className={adding ? 'px-4 py-2' : 'px-4'}>
              {adding ? (
                <GoalEditor
                  label="New goal"
                  initial=""
                  submitLabel="Add goal"
                  placeholder={`What do you want to do in ${year}?`}
                  onSubmit={goals.add}
                  onCancel={() => setAdding(false)}
                  clearOnSubmit
                />
              ) : (
                <AddRowButton label={`Add a ${year} goal`} onClick={() => setAdding(true)} />
              )}
            </li>
          </ul>
        </>
      )}
    </section>
  )
}
