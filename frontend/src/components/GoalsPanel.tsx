import { forwardRef, useImperativeHandle, useState } from 'react'
import { useYearGoals } from '../useYearGoals'
import type { Goal } from '../goals'
import GoalEditor from './GoalEditor'
import GoalRow from './GoalRow'

const COLLAPSED_KEY = 'owlet.goalsCollapsed'

export interface GoalsPanelHandle {
  refresh: () => Promise<void>
  flush: () => Promise<void>
}

function loadCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? '1' : '0')
  } catch {
    return
  }
}

const GoalsPanel = forwardRef<GoalsPanelHandle, { year: number }>(function GoalsPanel(
  { year },
  ref
) {
  const goals = useYearGoals(year)
  const [collapsed, setCollapsed] = useState(loadCollapsed)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const headingId = `goals-${year}`
  const listId = `goals-${year}-list`

  useImperativeHandle(ref, () => ({ refresh: goals.refresh, flush: goals.flush }))

  function toggle() {
    const next = !collapsed
    setCollapsed(next)
    saveCollapsed(next)
  }

  function handleSave(goal: Goal, text: string) {
    setEditingId(null)
    if (text !== goal.text) goals.save(goal.id, text)
  }

  return (
    <section aria-labelledby={headingId} className="mb-6">
      <div className="-mt-3 flex items-center justify-between px-1">
        <h2
          id={headingId}
          className="m-0 text-xs font-semibold tracking-wider text-gray-500 uppercase"
        >
          <span aria-hidden="true">🎯</span> {year} goals
        </h2>
        <div className="flex items-center gap-1 text-sm text-gray-400">
          {collapsed && goals.loaded && <span>{goals.goals.length} ·</span>}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls={listId}
            className="min-h-11 cursor-pointer px-1 text-gray-500"
          >
            {collapsed ? 'Show' : 'Hide'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div id={listId}>
          {goals.loadError && (
            <div
              role="alert"
              className="mb-2 flex items-center justify-between gap-4 rounded-lg bg-red-50 py-1 pr-1 pl-4 text-sm text-red-700"
            >
              <span>Couldn&apos;t load goals</span>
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
            !goals.loadError && <p className="px-1 text-sm text-gray-500">Loading…</p>
          ) : (
            <>
              {goals.goals.length === 0 && !goals.pendingDelete && (
                <p className="mb-2 px-1 text-sm text-gray-400">No goals for {year} yet</p>
              )}
              <ul className="m-0 list-none overflow-hidden rounded-xl bg-white p-0 shadow-sm">
                {goals.goals.map((goal) => (
                  <GoalRow
                    key={goal.id}
                    goal={goal}
                    editing={editingId === goal.id}
                    editDisabled={goals.savingIds.has(goal.id)}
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
                      className="min-h-10 cursor-pointer rounded-full px-4 font-semibold text-yellow-300"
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
                      submitLabel="Add"
                      onSubmit={goals.add}
                      onCancel={() => setAdding(false)}
                      clearOnSubmit
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAdding(true)}
                      className="min-h-11 w-full cursor-pointer text-left text-base text-blue-600"
                    >
                      + Add a goal for {year}
                    </button>
                  )}
                </li>
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  )
})

export default GoalsPanel
