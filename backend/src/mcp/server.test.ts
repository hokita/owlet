import { describe, it, expect, vi } from 'vitest'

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

import { listNotes } from '../services/reviews'
import { textOf, useMcpServer } from '../testing/mcpServer'

const { connect, limitCallsTo, url } = useMcpServer()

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
    limitCallsTo(3)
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
    const res = await fetch(url(), {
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
})
