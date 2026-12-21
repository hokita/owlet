import { describe, it, expect } from 'vitest'
import { toGoal } from './goals'

const createdAt = { toDate: () => new Date('2026-12-21T01:02:03.000Z') }

describe('toGoal', () => {
  it('maps a stored goal', () => {
    expect(toGoal('g1', { text: 'Run', source: 'api', createdAt })).toEqual({
      id: 'g1',
      text: 'Run',
      source: 'api',
      createdAt: '2026-12-21T01:02:03.000Z',
    })
  })

  it('treats any source other than api as app', () => {
    expect(toGoal('g1', { text: 'Run', createdAt }).source).toBe('app')
    expect(toGoal('g1', { text: 'Run', source: 'cli', createdAt }).source).toBe('app')
  })
})
