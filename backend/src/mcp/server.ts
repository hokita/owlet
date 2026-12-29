import type { Request, RequestHandler, Response } from 'express'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { toNodeHandler } from '@modelcontextprotocol/node'
import { z } from 'zod'
import {
  MAX_GOAL_TEXT,
  MAX_GOALS_PER_YEAR,
  MAX_NOTE_TEXT,
  MAX_YEAR,
  MIN_YEAR,
  NOTE_KINDS,
  NOTE_TYPES,
} from '../domain'
import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import {
  parseNoteId,
  parseNoteInput,
  parseNoteUpdate,
  parseYear,
  parseYearMonth,
} from '../services/noteInput'
import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import { parseGoalId, parseGoalText } from '../services/goalInput'
import type { RateLimiter } from '../middleware/rateLimit'

const YEARS = `${MIN_YEAR}–${MAX_YEAR}`
const NOTE_TEXT_RANGE = `1–${MAX_NOTE_TEXT} characters`
const GOAL_TEXT_RANGE = `1–${MAX_GOAL_TEXT} characters`
const MONTH_ERROR = `Invalid month: year must be ${YEARS} and month 1–12`
const YEAR_ERROR = `Invalid year: must be ${YEARS}`
const GOAL_TEXT_ERROR = `Invalid text: must be ${GOAL_TEXT_RANGE}`
const GOAL_ID = 'The goal id from list_goals'
const ERRORS = {
  'Invalid type': 'Invalid type: must be event, learn or next',
  'Invalid text': `Invalid text: must be ${NOTE_TEXT_RANGE}`,
  'Invalid kind':
    "Invalid kind: must be party, work, family, outing, personal or dev, and only on an event ('hobby' is now 'personal')",
} as const

const KIND_GUIDANCE = [
  'Optional, events only. Pick the one that fits best:',
  'party: drinking parties (飲み会)',
  'work: other job events such as meetings and business trips',
  'family: events centred on a family member',
  'outing: places you go: trips, exhibitions, day outings',
  'personal: personal events and hobbies (個人・趣味)',
  'dev: development (開発): coding, building or shipping software, at work or personally',
]

const kindEnum = () => z.enum(NOTE_KINDS, { error: ERRORS['Invalid kind'] })

const yearMonth = {
  year: z.number().int().describe(`Year, ${YEARS}`),
  month: z.number().int().describe('Month, 1–12'),
}

const goalYear = { year: z.number().int().describe(`Year, ${YEARS}`) }

function text(value: string): CallToolResult {
  return { content: [{ type: 'text', text: value }] }
}

function toolError(message: string): CallToolResult {
  return { ...text(message), isError: true }
}

function limited<A>(
  limiter: RateLimiter,
  failure: string,
  run: (args: A) => Promise<CallToolResult>
): (args: A) => Promise<CallToolResult> {
  return async (args) => {
    const allowed = limiter.take()
    if (!allowed.ok) {
      return toolError(`Rate limit reached: try again in ${allowed.retryAfterSeconds} seconds`)
    }
    try {
      return await run(args)
    } catch (err) {
      console.error(failure, err)
      return toolError('Internal error')
    }
  }
}

function createOwletMcpServer({ limiter }: { limiter: RateLimiter }): McpServer {
  const server = new McpServer({ name: 'owlet', version: '1.0.0' })

  server.registerTool(
    'list_notes',
    {
      description: "List the owner's owlet notes for one month.",
      inputSchema: z.object(yearMonth),
      annotations: { readOnlyHint: true },
    },
    limited(limiter, 'Failed to list notes', async (args) => {
      const ym = parseYearMonth(args.year, args.month)
      if (!ym) return toolError(MONTH_ERROR)
      const notes = await listNotes(ym.year, ym.month)
      return text(JSON.stringify({ ...ym, notes }))
    })
  )

  server.registerTool(
    'add_note',
    {
      description: 'Add a note to a month in owlet. The text may have several lines.',
      inputSchema: z.object({
        ...yearMonth,
        type: z
          .enum(NOTE_TYPES)
          .describe('event: something that happened; learn: something learned; next: a next step'),
        text: z.string().describe(`${NOTE_TEXT_RANGE}; line breaks allowed`),
        kind: kindEnum().optional().describe(KIND_GUIDANCE.join('\n')),
      }),
      annotations: { destructiveHint: false },
    },
    limited(limiter, 'Failed to add note', async (args) => {
      const ym = parseYearMonth(args.year, args.month)
      if (!ym) return toolError(MONTH_ERROR)
      const input = parseNoteInput(args)
      if (!input.ok) return toolError(ERRORS[input.error])
      const note = await addNote(ym.year, ym.month, {
        type: input.type,
        text: input.text,
        source: 'api',
        ...(input.kind && { kind: input.kind }),
      })
      return text(JSON.stringify(note))
    })
  )

  server.registerTool(
    'update_note',
    {
      description:
        "Change a note's text, type or month in owlet. Give only the fields to change; moveTo moves the note to another month.",
      inputSchema: z.object({
        ...yearMonth,
        id: z.string().describe('The note id from list_notes'),
        type: z
          .enum(NOTE_TYPES)
          .optional()
          .describe('event: something that happened; learn: something learned; next: a next step'),
        text: z.string().optional().describe(`${NOTE_TEXT_RANGE}; line breaks allowed`),
        kind: kindEnum()
          .nullable()
          .optional()
          .describe(
            [...KIND_GUIDANCE, 'null clears it; changing type to learn or next clears it.'].join(
              '\n'
            )
          ),
        moveTo: z.object(yearMonth).optional().describe('Month to move the note to'),
      }),
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    limited(limiter, 'Failed to update note', async (args) => {
      const ym = parseYearMonth(args.year, args.month)
      if (!ym) return toolError(MONTH_ERROR)
      const id = parseNoteId(args.id)
      if (!id) return toolError('Invalid id')
      const parsed = parseNoteUpdate(args)
      if (!parsed.ok) {
        if (parsed.error === 'Invalid month') return toolError(MONTH_ERROR)
        if (parsed.error === 'Nothing to update') return toolError(parsed.error)
        return toolError(ERRORS[parsed.error])
      }
      const updated = await updateNote(ym.year, ym.month, id, parsed.update)
      if (updated.status === 'not-found') return toolError('Note not found')
      if (updated.status === 'kind-needs-event') return toolError(ERRORS['Invalid kind'])
      const { year, month, note } = updated
      return text(JSON.stringify({ year, month, note }))
    })
  )

  server.registerTool(
    'delete_note',
    {
      description: 'Delete one note from a month in owlet. This cannot be undone.',
      inputSchema: z.object({
        ...yearMonth,
        id: z.string().describe('The note id from list_notes'),
      }),
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    limited(limiter, 'Failed to delete note', async (args) => {
      const ym = parseYearMonth(args.year, args.month)
      if (!ym) return toolError(MONTH_ERROR)
      const id = parseNoteId(args.id)
      if (!id) return toolError('Invalid id')
      if ((await deleteNote(ym.year, ym.month, id)) === 'not-found') {
        return toolError('Note not found')
      }
      return text(`Deleted note ${id}`)
    })
  )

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

  return server
}

function logMcpError(err: Error) {
  console.error('MCP request failed:', err.message)
}

export function createMcpRequestHandler({ limiter }: { limiter: RateLimiter }): RequestHandler {
  const factory = () => {
    const server = createOwletMcpServer({ limiter })
    server.server.onerror = logMcpError
    return server
  }
  const handle = toNodeHandler(createMcpHandler(factory, { onerror: logMcpError }), {
    onerror: logMcpError,
  })
  return (req: Request, res: Response) => {
    void handle(req, res, req.body)
  }
}
