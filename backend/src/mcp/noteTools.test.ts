import { describe, it, expect, vi } from 'vitest'

vi.mock('../services/reviews', () => ({
  listNotes: vi.fn(),
  addNote: vi.fn(),
  deleteNote: vi.fn(),
  updateNote: vi.fn(),
}))

import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import { textOf, useMcpServer } from '../testing/mcpServer'

const note = {
  id: 'n1',
  type: 'learn',
  text: 'From Muse',
  source: 'api',
  createdAt: '2026-11-15T00:00:00.000Z',
}

const { connect, limitCallsTo } = useMcpServer()

describe('note tools', () => {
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
      limitCallsTo(1)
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
})
