import { describe, it, expect, vi } from 'vitest'

vi.mock('../services/goals', () => ({
  listGoals: vi.fn(),
  addGoal: vi.fn(),
  updateGoal: vi.fn(),
  deleteGoal: vi.fn(),
}))

import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import type { Goal } from '../services/goals'
import { textOf, useMcpServer } from '../testing/mcpServer'

const { connect, limitCallsTo } = useMcpServer()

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
    limitCallsTo(1)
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
