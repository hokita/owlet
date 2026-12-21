import { expect, test } from '@playwright/test'
import { callMcpTool, callGoalTool, parseToolText } from '../fixtures/mcp'

const YEAR = 2002

interface Goal {
  id: string
  text: string
  source: string
}

test('an agent adds a goal once, even when it repeats the call, then edits and deletes it', async ({
  request,
}) => {
  const text = `Goal ${Date.now()}`

  const first = await callGoalTool<{ status: string; goal: Goal }>(request, 'add_goal', {
    year: YEAR,
    text,
  })
  expect(first.status).toBe('created')
  expect(first.goal).toMatchObject({ text, source: 'api' })

  const again = await callGoalTool<{ status: string; goal: Goal }>(request, 'add_goal', {
    year: YEAR,
    text: ` ${text.toUpperCase()} `,
  })
  expect(again).toEqual({ status: 'exists', goal: first.goal })

  const listed = await callGoalTool<{ year: number; goals: Goal[] }>(request, 'list_goals', {
    year: YEAR,
  })
  expect(listed.goals.filter((g) => g.text === text)).toHaveLength(1)

  const updated = await callGoalTool<{ year: number; goal: Goal }>(request, 'update_goal', {
    year: YEAR,
    id: first.goal.id,
    text: `${text} by March`,
  })
  expect(updated.goal.text).toBe(`${text} by March`)

  const deleted = parseToolText(
    await callMcpTool(request, 'delete_goal', { year: YEAR, id: first.goal.id })
  )
  expect(deleted).toBe(`Deleted goal ${first.goal.id}`)

  const after = await callGoalTool<{ goals: Goal[] }>(request, 'list_goals', { year: YEAR })
  expect(after.goals.map((g) => g.id)).not.toContain(first.goal.id)
})
