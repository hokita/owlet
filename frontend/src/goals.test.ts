import { describe, expect, it } from 'vitest'
import { MAX_GOAL_TEXT } from './domain'
import { goalTextLength, mergeGoals, replaceGoal } from './goals'
import type { Goal } from './goals'

const goal = (id: string, createdAt: string, text = id): Goal => ({
  id,
  text,
  source: 'app',
  createdAt,
})

describe('mergeGoals', () => {
  it('adds new goals and keeps creation order', () => {
    const a = goal('a', '2026-12-01T00:00:00.000Z')
    const b = goal('b', '2026-12-02T00:00:00.000Z')
    const c = goal('c', '2026-12-03T00:00:00.000Z')
    expect(mergeGoals([c, a], [b])).toEqual([a, b, c])
  })

  it('replaces a goal with the same id', () => {
    const a = goal('a', '2026-12-01T00:00:00.000Z', 'old')
    const updated = { ...a, text: 'new' }
    expect(mergeGoals([a], [updated])).toEqual([updated])
  })
})

describe('replaceGoal', () => {
  it('swaps only the matching goal', () => {
    const a = goal('a', '2026-12-01T00:00:00.000Z')
    const b = goal('b', '2026-12-02T00:00:00.000Z')
    expect(replaceGoal([a, b], { ...b, text: 'x' })).toEqual([a, { ...b, text: 'x' }])
  })
})

describe('goalTextLength', () => {
  it('counts the text the server will store', () => {
    expect(MAX_GOAL_TEXT).toBe(200)
    expect(goalTextLength('  Run  ')).toBe(3)
    expect(goalTextLength('   ')).toBe(0)
  })
})
