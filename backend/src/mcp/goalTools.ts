import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { MAX_GOAL_TEXT, MAX_GOALS_PER_YEAR, MAX_YEAR, MIN_YEAR } from '../domain'
import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import { parseGoalId, parseGoalText } from '../services/goalInput'
import { parseYear } from '../services/noteInput'
import type { RateLimiter } from '../middleware/rateLimit'
import { limited, text, toolError } from './toolResult'

const YEARS = `${MIN_YEAR}–${MAX_YEAR}`
const GOAL_TEXT_RANGE = `1–${MAX_GOAL_TEXT} characters`
const YEAR_ERROR = `Invalid year: must be ${YEARS}`
const GOAL_TEXT_ERROR = `Invalid text: must be ${GOAL_TEXT_RANGE}`
const GOAL_ID = 'The goal id from list_goals'

const goalYear = { year: z.number().int().describe(`Year, ${YEARS}`) }

function registerListGoals(server: McpServer, limiter: RateLimiter): void {
  server.registerTool(
    'list_goals',
    {
      description: "List the owner's owlet goals for one year, in the order they were added.",
      inputSchema: z.object(goalYear),
      annotations: { readOnlyHint: true },
    },
    limited(limiter, 'Failed to list goals', async (args) => {
      const year = parseYear(args.year)
      if (year === null) return toolError(YEAR_ERROR)
      return text(JSON.stringify({ year, goals: await listGoals(year) }))
    })
  )
}

function registerAddGoal(server: McpServer, limiter: RateLimiter): void {
  server.registerTool(
    'add_goal',
    {
      description: `Add one goal to a year in owlet (at most ${MAX_GOALS_PER_YEAR} a year). Adding text the year already has, ignoring case and surrounding space, returns that goal with status "exists" and adds nothing.`,
      inputSchema: z.object({
        ...goalYear,
        text: z.string().describe(`${GOAL_TEXT_RANGE}; one goal per call`),
      }),
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    limited(limiter, 'Failed to add goal', async (args) => {
      const year = parseYear(args.year)
      if (year === null) return toolError(YEAR_ERROR)
      const goalText = parseGoalText(args.text)
      if (goalText === null) return toolError(GOAL_TEXT_ERROR)
      const result = await addGoal(year, { text: goalText, source: 'api' })
      if (result.status === 'full') {
        return toolError(`Too many goals: ${year} already has ${MAX_GOALS_PER_YEAR}`)
      }
      return text(JSON.stringify(result))
    })
  )
}

function registerUpdateGoal(server: McpServer, limiter: RateLimiter): void {
  server.registerTool(
    'update_goal',
    {
      description: "Change a goal's text in owlet.",
      inputSchema: z.object({
        ...goalYear,
        id: z.string().describe(GOAL_ID),
        text: z.string().describe(GOAL_TEXT_RANGE),
      }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    limited(limiter, 'Failed to update goal', async (args) => {
      const year = parseYear(args.year)
      if (year === null) return toolError(YEAR_ERROR)
      const id = parseGoalId(args.id)
      if (!id) return toolError('Invalid id')
      const goalText = parseGoalText(args.text)
      if (goalText === null) return toolError(GOAL_TEXT_ERROR)
      const result = await updateGoal(year, id, goalText)
      if (result.status === 'not-found') return toolError('Goal not found')
      return text(JSON.stringify({ year, goal: result.goal }))
    })
  )
}

function registerDeleteGoal(server: McpServer, limiter: RateLimiter): void {
  server.registerTool(
    'delete_goal',
    {
      description: 'Delete one goal from a year in owlet. This cannot be undone.',
      inputSchema: z.object({ ...goalYear, id: z.string().describe(GOAL_ID) }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    limited(limiter, 'Failed to delete goal', async (args) => {
      const year = parseYear(args.year)
      if (year === null) return toolError(YEAR_ERROR)
      const id = parseGoalId(args.id)
      if (!id) return toolError('Invalid id')
      await deleteGoal(year, id)
      return text(`Deleted goal ${id}`)
    })
  )
}

export function registerGoalTools(server: McpServer, limiter: RateLimiter): void {
  registerListGoals(server, limiter)
  registerAddGoal(server, limiter)
  registerUpdateGoal(server, limiter)
  registerDeleteGoal(server, limiter)
}
