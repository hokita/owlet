import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { MAX_NOTE_TEXT, MAX_YEAR, MIN_YEAR, NOTE_KINDS, NOTE_TYPES } from '../domain'
import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import { parseNoteId, parseNoteInput, parseNoteUpdate, parseYearMonth } from '../services/noteInput'
import type { RateLimiter } from '../middleware/rateLimit'
import { limited, text, toolError } from './toolResult'

const YEARS = `${MIN_YEAR}–${MAX_YEAR}`
const NOTE_TEXT_RANGE = `1–${MAX_NOTE_TEXT} characters`
const MONTH_ERROR = `Invalid month: year must be ${YEARS} and month 1–12`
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

function registerListNotes(server: McpServer, limiter: RateLimiter): void {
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
}

function registerAddNote(server: McpServer, limiter: RateLimiter): void {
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
}

function registerUpdateNote(server: McpServer, limiter: RateLimiter): void {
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
}

function registerDeleteNote(server: McpServer, limiter: RateLimiter): void {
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
}

export function registerNoteTools(server: McpServer, limiter: RateLimiter): void {
  registerListNotes(server, limiter)
  registerAddNote(server, limiter)
  registerUpdateNote(server, limiter)
  registerDeleteNote(server, limiter)
}
