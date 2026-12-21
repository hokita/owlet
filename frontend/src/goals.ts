export const MAX_GOAL_TEXT = 200

export const MAX_GOALS_PER_YEAR = 20

export type GoalSource = 'app' | 'api'

export interface Goal {
  id: string
  text: string
  source: GoalSource
  createdAt: string
}

export function mergeGoals(current: Goal[], incoming: Goal[]): Goal[] {
  const byId = new Map(current.map((g) => [g.id, g]))
  for (const goal of incoming) byId.set(goal.id, goal)
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function replaceGoal(goals: Goal[], goal: Goal): Goal[] {
  return goals.map((g) => (g.id === goal.id ? goal : g))
}

export function goalTextLength(text: string): number {
  return text.trim().length
}

export interface LocalGoalChanges {
  added: ReadonlySet<string>
  deleted: ReadonlySet<string>
  edited: ReadonlySet<string>
}

export function applyGoalRefresh(current: Goal[], server: Goal[], local: LocalGoalChanges): Goal[] {
  return mergeGoals(
    server.filter((g) => !local.deleted.has(g.id)),
    current.filter(
      (g) => !local.deleted.has(g.id) && (local.added.has(g.id) || local.edited.has(g.id))
    )
  )
}
