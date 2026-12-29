import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'

vi.mock('../services/reviews', () => ({
  listNotes: vi.fn(),
  addNote: vi.fn(),
  deleteNote: vi.fn(),
  updateNote: vi.fn(),
}))

vi.mock('../services/goals', () => ({
  listGoals: vi.fn(),
  addGoal: vi.fn(),
  updateGoal: vi.fn(),
  deleteGoal: vi.fn(),
}))

import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import type { Goal } from '../services/goals'
import { createRateLimiter } from '../middleware/rateLimit'
import type { RateLimiter } from '../middleware/rateLimit'
import { createMcpRequestHandler } from './server'

const note = {
  id: 'n1',
  type: 'learn',
  text: 'From Muse',
  source: 'api',
  createdAt: '2026-11-15T00:00:00.000Z',
}

let limiter: RateLimiter
let server: Server
let url: URL
const clients: Client[] = []

beforeAll(async () => {
  const delegating: RateLimiter = { take: () => limiter.take() }
  const app = express()
    .use(express.json())
    .all('/mcp', createMcpRequestHandler({ limiter: delegating }))
  server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  url = new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`)
})

afterAll(() => new Promise((resolve) => server.close(resolve)))

beforeEach(() => {
  vi.clearAllMocks()
  limiter = createRateLimiter({ limit: 1000, windowMs: 3_600_000 })
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map((c) => c.close()))
})

async function connect(options?: ConstructorParameters<typeof Client>[1]) {
  const client = new Client({ name: 'test', version: '0' }, options)
  await client.connect(new StreamableHTTPClientTransport(url))
  clients.push(client)
  return client
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[]
  return first.text
}

describe('owlet MCP server', () => {
  it('lists the same eight tools with unchanged schemas and annotations', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools).toMatchInlineSnapshot(`
      [
        {
          "annotations": {
            "readOnlyHint": true,
          },
          "description": "List the owner's owlet notes for one month.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "month": {
                "description": "Month, 1–12",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "month",
            ],
            "type": "object",
          },
          "name": "list_notes",
        },
        {
          "annotations": {
            "destructiveHint": false,
          },
          "description": "Add a note to a month in owlet. The text may have several lines.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "kind": {
                "description": "Optional, events only. Pick the one that fits best:
      party: drinking parties (飲み会)
      work: other job events such as meetings and business trips
      family: events centred on a family member
      outing: places you go: trips, exhibitions, day outings
      personal: personal events and hobbies (個人・趣味)
      dev: development (開発): coding, building or shipping software, at work or personally",
                "enum": [
                  "party",
                  "work",
                  "family",
                  "outing",
                  "personal",
                  "dev",
                ],
                "type": "string",
              },
              "month": {
                "description": "Month, 1–12",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
              "text": {
                "description": "1–500 characters; line breaks allowed",
                "type": "string",
              },
              "type": {
                "description": "event: something that happened; learn: something learned; next: a next step",
                "enum": [
                  "event",
                  "learn",
                  "next",
                ],
                "type": "string",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "month",
              "type",
              "text",
            ],
            "type": "object",
          },
          "name": "add_note",
        },
        {
          "annotations": {
            "destructiveHint": true,
            "idempotentHint": false,
          },
          "description": "Change a note's text, type or month in owlet. Give only the fields to change; moveTo moves the note to another month.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "id": {
                "description": "The note id from list_notes",
                "type": "string",
              },
              "kind": {
                "anyOf": [
                  {
                    "enum": [
                      "party",
                      "work",
                      "family",
                      "outing",
                      "personal",
                      "dev",
                    ],
                    "type": "string",
                  },
                  {
                    "type": "null",
                  },
                ],
                "description": "Optional, events only. Pick the one that fits best:
      party: drinking parties (飲み会)
      work: other job events such as meetings and business trips
      family: events centred on a family member
      outing: places you go: trips, exhibitions, day outings
      personal: personal events and hobbies (個人・趣味)
      dev: development (開発): coding, building or shipping software, at work or personally
      null clears it; changing type to learn or next clears it.",
              },
              "month": {
                "description": "Month, 1–12",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
              "moveTo": {
                "description": "Month to move the note to",
                "properties": {
                  "month": {
                    "description": "Month, 1–12",
                    "maximum": 9007199254740991,
                    "minimum": -9007199254740991,
                    "type": "integer",
                  },
                  "year": {
                    "description": "Year, 2000–2100",
                    "maximum": 9007199254740991,
                    "minimum": -9007199254740991,
                    "type": "integer",
                  },
                },
                "required": [
                  "year",
                  "month",
                ],
                "type": "object",
              },
              "text": {
                "description": "1–500 characters; line breaks allowed",
                "type": "string",
              },
              "type": {
                "description": "event: something that happened; learn: something learned; next: a next step",
                "enum": [
                  "event",
                  "learn",
                  "next",
                ],
                "type": "string",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "month",
              "id",
            ],
            "type": "object",
          },
          "name": "update_note",
        },
        {
          "annotations": {
            "destructiveHint": true,
            "idempotentHint": true,
          },
          "description": "Delete one note from a month in owlet. This cannot be undone.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "id": {
                "description": "The note id from list_notes",
                "type": "string",
              },
              "month": {
                "description": "Month, 1–12",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "month",
              "id",
            ],
            "type": "object",
          },
          "name": "delete_note",
        },
        {
          "annotations": {
            "readOnlyHint": true,
          },
          "description": "List the owner's owlet goals for one year, in the order they were added.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
            ],
            "type": "object",
          },
          "name": "list_goals",
        },
        {
          "annotations": {
            "destructiveHint": false,
            "idempotentHint": true,
          },
          "description": "Add one goal to a year in owlet (at most 20 a year). Adding text the year already has, ignoring case and surrounding space, returns that goal with status "exists" and adds nothing.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "text": {
                "description": "1–200 characters; one goal per call",
                "type": "string",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "text",
            ],
            "type": "object",
          },
          "name": "add_goal",
        },
        {
          "annotations": {
            "destructiveHint": true,
            "idempotentHint": true,
          },
          "description": "Change a goal's text in owlet.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "id": {
                "description": "The goal id from list_goals",
                "type": "string",
              },
              "text": {
                "description": "1–200 characters",
                "type": "string",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "id",
              "text",
            ],
            "type": "object",
          },
          "name": "update_goal",
        },
        {
          "annotations": {
            "destructiveHint": true,
            "idempotentHint": true,
          },
          "description": "Delete one goal from a year in owlet. This cannot be undone.",
          "inputSchema": {
            "$schema": "https://json-schema.org/draft/2020-12/schema",
            "properties": {
              "id": {
                "description": "The goal id from list_goals",
                "type": "string",
              },
              "year": {
                "description": "Year, 2000–2100",
                "maximum": 9007199254740991,
                "minimum": -9007199254740991,
                "type": "integer",
              },
            },
            "required": [
              "year",
              "id",
            ],
            "type": "object",
          },
          "name": "delete_goal",
        },
      ]
    `)
  })

  it('lists the eight tools with their annotations', async () => {
    const { tools } = await (await connect()).listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'add_goal',
      'add_note',
      'delete_goal',
      'delete_note',
      'list_goals',
      'list_notes',
      'update_goal',
      'update_note',
    ])
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]))
    expect(byName.delete_note.annotations?.destructiveHint).toBe(true)
    expect(byName.update_note.annotations?.destructiveHint).toBe(true)
    expect(byName.list_notes.annotations?.readOnlyHint).toBe(true)
    const typeSchema = (
      byName.add_note.inputSchema.properties as Record<string, { enum?: string[] }>
    ).type
    expect(typeSchema.enum).toEqual(['event', 'learn', 'next'])
  })

  it("list_notes returns the month's notes", async () => {
    vi.mocked(listNotes).mockResolvedValue([note] as never)
    const result = await (
      await connect()
    ).callTool({ name: 'list_notes', arguments: { year: 2026, month: 11 } })
    expect(result.isError).toBeFalsy()
    expect(JSON.parse(textOf(result))).toEqual({ year: 2026, month: 11, notes: [note] })
    expect(listNotes).toHaveBeenCalledWith(2026, 11)
  })

  it('add_note saves a trimmed note with source api', async () => {
    vi.mocked(addNote).mockResolvedValue(note as never)
    const result = await (
      await connect()
    ).callTool({
      name: 'add_note',
      arguments: { year: 2026, month: 11, type: 'learn', text: '  From Muse  ' },
    })
    expect(result.isError).toBeFalsy()
    expect(addNote).toHaveBeenCalledWith(2026, 11, {
      type: 'learn',
      text: 'From Muse',
      source: 'api',
    })
    expect(JSON.parse(textOf(result))).toEqual(note)
  })

  it('add_note keeps line breaks', async () => {
    vi.mocked(addNote).mockResolvedValue(note as never)
    const result = await (
      await connect()
    ).callTool({
      name: 'add_note',
      arguments: { year: 2026, month: 11, type: 'event', text: 'a\r\nb' },
    })
    expect(result.isError).toBeFalsy()
    expect(addNote).toHaveBeenCalledWith(2026, 11, {
      type: 'event',
      text: 'a\nb',
      source: 'api',
    })
  })

  it('says line breaks are allowed', async () => {
    const { tools } = await (await connect()).listTools()
    for (const name of ['add_note', 'update_note']) {
      const props = tools.find((t) => t.name === name)?.inputSchema.properties as Record<
        string,
        { description?: string }
      >
      expect(props.text.description).toBe('1–500 characters; line breaks allowed')
    }
  })

  describe('kinds', () => {
    const KIND_GUIDANCE = [
      'party: drinking parties (飲み会)',
      'work: other job events such as meetings and business trips',
      'family: events centred on a family member',
      'outing: places you go: trips, exhibitions, day outings',
      'personal: personal events and hobbies (個人・趣味)',
      'dev: development (開発): coding, building or shipping software, at work or personally',
    ]
    const KIND_ERROR =
      "Invalid kind: must be party, work, family, outing, personal or dev, and only on an event ('hobby' is now 'personal')"

    interface Schema {
      enum?: unknown[]
      type?: string
      anyOf?: Schema[]
      description?: string
    }

    function allowedValues(schema: Schema): unknown[] {
      const own = schema.enum ?? (schema.type === 'null' ? [null] : [])
      return [...own, ...(schema.anyOf ?? []).flatMap(allowedValues)]
    }

    async function kindSchema(tool: string): Promise<Schema> {
      const { tools } = await (await connect()).listTools()
      const props = tools.find((t) => t.name === tool)?.inputSchema.properties as Record<
        string,
        Schema
      >
      return props.kind
    }

    it('add_note lists the six kinds with guidance', async () => {
      const schema = await kindSchema('add_note')
      expect(allowedValues(schema)).toEqual([
        'party',
        'work',
        'family',
        'outing',
        'personal',
        'dev',
      ])
      for (const line of KIND_GUIDANCE) expect(schema.description).toContain(line)
    })

    it('update_note lists the six kinds, allows null and says how to clear', async () => {
      const schema = await kindSchema('update_note')
      expect(allowedValues(schema)).toEqual([
        'party',
        'work',
        'family',
        'outing',
        'personal',
        'dev',
        null,
      ])
      for (const line of KIND_GUIDANCE) expect(schema.description).toContain(line)
      expect(schema.description).toContain(
        'null clears it; changing type to learn or next clears it.'
      )
    })

    it('add_note saves the kind', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      const result = await (
        await connect()
      ).callTool({
        name: 'add_note',
        arguments: { year: 2026, month: 11, type: 'event', text: 'Dinner', kind: 'party' },
      })
      expect(result.isError).toBeFalsy()
      expect(addNote).toHaveBeenCalledWith(2026, 11, {
        type: 'event',
        text: 'Dinner',
        source: 'api',
        kind: 'party',
      })
    })

    it('add_note saves a dev kind', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      const result = await (
        await connect()
      ).callTool({
        name: 'add_note',
        arguments: { year: 2026, month: 11, type: 'event', text: 'Ship', kind: 'dev' },
      })
      expect(result.isError).toBeFalsy()
      expect(addNote).toHaveBeenCalledWith(2026, 11, {
        type: 'event',
        text: 'Ship',
        source: 'api',
        kind: 'dev',
      })
    })

    it.each([
      ['add_note', { type: 'event', text: 'x' }],
      ['update_note', { id: 'n1' }],
    ])('%s rejects hobby and names personal', async (name, args) => {
      const result = await (
        await connect()
      ).callTool({ name, arguments: { year: 2026, month: 11, ...args, kind: 'hobby' } })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("'hobby' is now 'personal'")
      expect(addNote).not.toHaveBeenCalled()
      expect(updateNote).not.toHaveBeenCalled()
    })

    it('add_note rejects a kind on a learn', async () => {
      const result = await (
        await connect()
      ).callTool({
        name: 'add_note',
        arguments: { year: 2026, month: 11, type: 'learn', text: 'x', kind: 'outing' },
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(KIND_ERROR)
      expect(addNote).not.toHaveBeenCalled()
    })

    it.each(['idea', 'trip'])('add_note rejects the unknown kind %s', async (kind) => {
      const result = await (
        await connect()
      ).callTool({
        name: 'add_note',
        arguments: { year: 2026, month: 11, type: 'event', text: 'x', kind },
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('kind')
      expect(addNote).not.toHaveBeenCalled()
    })

    it('update_note clears the kind with null', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const result = await (
        await connect()
      ).callTool({
        name: 'update_note',
        arguments: { year: 2026, month: 11, id: 'n1', kind: null },
      })
      expect(result.isError).toBeFalsy()
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { kind: null })
    })

    it('update_note reports a kind on a stored non-event', async () => {
      vi.mocked(updateNote).mockResolvedValue({ status: 'kind-needs-event' })
      const result = await (
        await connect()
      ).callTool({
        name: 'update_note',
        arguments: { year: 2026, month: 11, id: 'n1', kind: 'dev' },
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(KIND_ERROR)
    })

    it('list_notes returns the kind', async () => {
      const withKind = { ...note, type: 'event', kind: 'outing' }
      vi.mocked(listNotes).mockResolvedValue([withKind] as never)
      const result = await (
        await connect()
      ).callTool({ name: 'list_notes', arguments: { year: 2026, month: 11 } })
      expect(JSON.parse(textOf(result)).notes).toEqual([withKind])
    })
  })

  it('add_note accepts exactly 500 characters', async () => {
    vi.mocked(addNote).mockResolvedValue(note as never)
    const result = await (
      await connect()
    ).callTool({
      name: 'add_note',
      arguments: { year: 2026, month: 11, type: 'event', text: 'x'.repeat(500) },
    })
    expect(result.isError).toBeFalsy()
    expect(addNote).toHaveBeenCalledTimes(1)
  })

  it('delete_note says when the note is not in that month', async () => {
    vi.mocked(deleteNote).mockResolvedValue('not-found')
    const result = await (
      await connect()
    ).callTool({ name: 'delete_note', arguments: { year: 2026, month: 11, id: 'n1' } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Note not found')
  })

  it('delete_note deletes by id', async () => {
    vi.mocked(deleteNote).mockResolvedValue('deleted')
    const result = await (
      await connect()
    ).callTool({ name: 'delete_note', arguments: { year: 2026, month: 11, id: 'n1' } })
    expect(result.isError).toBeFalsy()
    expect(deleteNote).toHaveBeenCalledWith(2026, 11, 'n1')
    expect(textOf(result)).toBe('Deleted note n1')
  })

  const MONTH = 'Invalid month: year must be 2000–2100 and month 1–12'
  const TEXT = 'Invalid text: must be 1–500 characters'
  it.each([
    ['list_notes', { year: 2026, month: 13 }, MONTH],
    ['add_note', { year: 2026, month: 13, type: 'event', text: 'x' }, MONTH],
    ['delete_note', { year: 2026, month: 13, id: 'n1' }, MONTH],
    ['list_notes', { year: 1999, month: 1 }, MONTH],
    ['add_note', { year: 2026, month: 11, type: 'event', text: '   ' }, TEXT],
    ['add_note', { year: 2026, month: 11, type: 'event', text: 'x'.repeat(501) }, TEXT],
    ['delete_note', { year: 2026, month: 11, id: 'a/b' }, 'Invalid id'],
  ])('%s %j is a tool error', async (name, args, message) => {
    const result = await (await connect()).callTool({ name, arguments: args })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe(message)
    expect(listNotes).not.toHaveBeenCalled()
    expect(addNote).not.toHaveBeenCalled()
    expect(deleteNote).not.toHaveBeenCalled()
  })

  describe('update_note', () => {
    const call = async (args: Record<string, unknown>) =>
      (await connect()).callTool({ name: 'update_note', arguments: args })

    it('keeps line breaks', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const result = await call({ year: 2026, month: 11, id: 'n1', text: 'a\nb' })
      expect(result.isError).toBeFalsy()
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'a\nb' })
    })

    it('updates the note and returns where it lives', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const result = await call({ year: 2026, month: 11, id: 'n1', text: ' Fixed ' })
      expect(result.isError).toBeFalsy()
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'Fixed' })
      expect(JSON.parse(textOf(result))).toEqual({ year: 2026, month: 11, note })
    })

    it('moves a note', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 12,
        note,
      } as never)
      const result = await call({
        year: 2026,
        month: 11,
        id: 'n1',
        moveTo: { year: 2026, month: 12 },
      })
      expect(result.isError).toBeFalsy()
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', {
        moveTo: { year: 2026, month: 12 },
      })
    })

    it('ignores source', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const result = await call({ year: 2026, month: 11, id: 'n1', text: 'x', source: 'app' })
      expect(result.isError).toBeFalsy()
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'x' })
    })

    it('reports a missing note', async () => {
      vi.mocked(updateNote).mockResolvedValue({ status: 'not-found' })
      const result = await call({ year: 2026, month: 11, id: 'n1', text: 'x' })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe('Note not found')
    })

    it.each([
      [{ year: 2026, month: 11, id: 'n1', text: '' }, TEXT],
      [{ year: 2026, month: 11, id: 'n1', moveTo: { year: 1999, month: 1 } }, MONTH],
      [{ year: 2026, month: 13, id: 'n1', text: 'x' }, MONTH],
      [{ year: 2026, month: 11, id: 'n1' }, 'Nothing to update'],
      [{ year: 2026, month: 11, id: 'a/b', text: 'x' }, 'Invalid id'],
    ])('validates like add_note: %j', async (args, message) => {
      const result = await call(args)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(message)
      expect(updateNote).not.toHaveBeenCalled()
    })

    it('counts against the rate limit', async () => {
      limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const client = await connect()
      const run = () =>
        client.callTool({
          name: 'update_note',
          arguments: { year: 2026, month: 11, id: 'n1', text: 'x' },
        })
      expect((await run()).isError).toBeFalsy()
      const limited = await run()
      expect(limited.isError).toBe(true)
      expect(textOf(limited)).toMatch(/^Rate limit reached/)
      expect(updateNote).toHaveBeenCalledTimes(1)
    })
  })

  it('rejects an unknown note type as a tool error', async () => {
    const result = await (
      await connect()
    ).callTool({ name: 'add_note', arguments: { year: 2026, month: 11, type: 'idea', text: 'x' } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('type')
    expect(addNote).not.toHaveBeenCalled()
  })

  it('returns Internal error when Firestore fails', async () => {
    vi.mocked(listNotes).mockRejectedValue(new Error('boom'))
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await (
      await connect()
    ).callTool({ name: 'list_notes', arguments: { year: 2026, month: 11 } })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toBe('Internal error')
    expect(errSpy).toHaveBeenCalled()
    errSpy.mockRestore()
  })

  it('counts only tool calls against the limit', async () => {
    limiter = createRateLimiter({ limit: 3, windowMs: 3_600_000 })
    vi.mocked(listNotes).mockResolvedValue([])
    for (let i = 0; i < 3; i++) {
      const client = await connect()
      for (let j = 0; j < 5; j++) await client.listTools()
    }
    const client = await connect()
    const call = () => client.callTool({ name: 'list_notes', arguments: { year: 2026, month: 11 } })
    for (let i = 0; i < 3; i++) expect((await call()).isError).toBeFalsy()
    const limited = await call()
    expect(limited.isError).toBe(true)
    expect(textOf(limited)).toMatch(/^Rate limit reached: try again in \d+ seconds$/)
    expect(listNotes).toHaveBeenCalledTimes(3)
  })

  it('logs requests the SDK rejects, without the request headers', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: 'Bearer secret-value',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    })
    expect(res.status).toBe(406)
    expect(errSpy).toHaveBeenCalledWith('MCP request failed:', expect.any(String))
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain('secret-value')
    errSpy.mockRestore()
  })

  it('answers the 2026-07-28 revision too', async () => {
    const client = await connect({ versionNegotiation: { mode: 'auto' } })
    const { tools } = await client.listTools()
    expect(tools).toHaveLength(8)
  })

  describe('goals', () => {
    const goal: Goal = {
      id: 'g1',
      text: 'Run a half marathon',
      source: 'api',
      createdAt: '2026-12-21T00:00:00.000Z',
    }
    const YEAR = 'Invalid year: must be 2000–2100'
    const GOAL_TEXT = 'Invalid text: must be 1–200 characters'
    const call = async (name: string, args: Record<string, unknown>) =>
      (await connect()).callTool({ name, arguments: args })

    it('annotates the goal tools', async () => {
      const { tools } = await (await connect()).listTools()
      const byName = Object.fromEntries(tools.map((t) => [t.name, t.annotations]))
      expect(byName.list_goals).toMatchObject({ readOnlyHint: true })
      expect(byName.add_goal).toMatchObject({ destructiveHint: false, idempotentHint: true })
      expect(byName.update_goal).toMatchObject({ destructiveHint: true, idempotentHint: true })
      expect(byName.delete_goal).toMatchObject({ destructiveHint: true, idempotentHint: true })
    })

    it('describes add_goal text and the id fields', async () => {
      const { tools } = await (await connect()).listTools()
      const props = (name: string) =>
        tools.find((t) => t.name === name)?.inputSchema.properties as Record<
          string,
          { description?: string }
        >
      expect(props('add_goal').text.description).toBe('1–200 characters; one goal per call')
      expect(props('update_goal').id.description).toBe('The goal id from list_goals')
      expect(props('delete_goal').id.description).toBe('The goal id from list_goals')
    })

    it("list_goals returns the year's goals", async () => {
      vi.mocked(listGoals).mockResolvedValue([goal])
      const result = await call('list_goals', { year: 2027 })
      expect(result.isError).toBeFalsy()
      expect(JSON.parse(textOf(result))).toEqual({ year: 2027, goals: [goal] })
      expect(listGoals).toHaveBeenCalledWith(2027)
    })

    it('add_goal saves a normalized goal with source api', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'created', goal })
      const result = await call('add_goal', { year: 2027, text: '  Run a half marathon ' })
      expect(result.isError).toBeFalsy()
      expect(addGoal).toHaveBeenCalledWith(2027, { text: 'Run a half marathon', source: 'api' })
      expect(JSON.parse(textOf(result))).toEqual({ status: 'created', goal })
    })

    it('add_goal returns an existing goal as exists', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'exists', goal })
      const result = await call('add_goal', { year: 2027, text: 'run a half marathon' })
      expect(result.isError).toBeFalsy()
      expect(JSON.parse(textOf(result))).toEqual({ status: 'exists', goal })
    })

    it('add_goal reports a full year', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'full' })
      const result = await call('add_goal', { year: 2027, text: 'One more' })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe('Too many goals: 2027 already has 20')
    })

    it('add_goal accepts exactly 200 characters', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'created', goal })
      const result = await call('add_goal', { year: 2027, text: 'x'.repeat(200) })
      expect(result.isError).toBeFalsy()
      expect(addGoal).toHaveBeenCalledTimes(1)
    })

    it('update_goal changes the text', async () => {
      const updated: Goal = { ...goal, text: 'Run a full marathon' }
      vi.mocked(updateGoal).mockResolvedValue({ status: 'updated', goal: updated })
      const result = await call('update_goal', {
        year: 2027,
        id: 'g1',
        text: ' Run a full marathon ',
      })
      expect(result.isError).toBeFalsy()
      expect(updateGoal).toHaveBeenCalledWith(2027, 'g1', 'Run a full marathon')
      expect(JSON.parse(textOf(result))).toEqual({ year: 2027, goal: updated })
    })

    it('update_goal reports a missing goal', async () => {
      vi.mocked(updateGoal).mockResolvedValue({ status: 'not-found' })
      const result = await call('update_goal', { year: 2027, id: 'g1', text: 'x' })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe('Goal not found')
    })

    it('delete_goal deletes by id', async () => {
      vi.mocked(deleteGoal).mockResolvedValue()
      const result = await call('delete_goal', { year: 2027, id: 'g1' })
      expect(result.isError).toBeFalsy()
      expect(deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      expect(textOf(result)).toBe('Deleted goal g1')
    })

    it.each([
      ['list_goals', { year: 1999 }, YEAR],
      ['add_goal', { year: 2101, text: 'x' }, YEAR],
      ['update_goal', { year: 1999, id: 'g1', text: 'x' }, YEAR],
      ['delete_goal', { year: 1999, id: 'g1' }, YEAR],
      ['add_goal', { year: 2027, text: '   ' }, GOAL_TEXT],
      ['add_goal', { year: 2027, text: 'x'.repeat(201) }, GOAL_TEXT],
      ['update_goal', { year: 2027, id: 'g1', text: '' }, GOAL_TEXT],
      ['update_goal', { year: 2027, id: 'a/b', text: 'x' }, 'Invalid id'],
      ['delete_goal', { year: 2027, id: 'a/b' }, 'Invalid id'],
    ])('%s %j is a tool error', async (name, args, message) => {
      const result = await call(name, args)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(message)
      expect(listGoals).not.toHaveBeenCalled()
      expect(addGoal).not.toHaveBeenCalled()
      expect(updateGoal).not.toHaveBeenCalled()
      expect(deleteGoal).not.toHaveBeenCalled()
    })

    it('saves only text, ignoring a source argument', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'created', goal })
      await call('add_goal', { year: 2027, text: 'Run', source: 'app' })
      expect(addGoal).toHaveBeenCalledWith(2027, { text: 'Run', source: 'api' })
    })

    it('counts against the shared rate limit', async () => {
      limiter = createRateLimiter({ limit: 1, windowMs: 3_600_000 })
      vi.mocked(listGoals).mockResolvedValue([])
      const client = await connect()
      const run = () => client.callTool({ name: 'list_goals', arguments: { year: 2027 } })
      expect((await run()).isError).toBeFalsy()
      const limited = await run()
      expect(limited.isError).toBe(true)
      expect(textOf(limited)).toMatch(/^Rate limit reached: try again in \d+ seconds$/)
      expect(listGoals).toHaveBeenCalledTimes(1)
    })

    it('returns Internal error when Firestore fails', async () => {
      vi.mocked(addGoal).mockRejectedValue(new Error('boom'))
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const result = await call('add_goal', { year: 2027, text: 'Run' })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe('Internal error')
      expect(errSpy).toHaveBeenCalled()
      errSpy.mockRestore()
    })
  })
})
