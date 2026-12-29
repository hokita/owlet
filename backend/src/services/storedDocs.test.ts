import { describe, it, expect } from 'vitest'
import { Timestamp } from 'firebase-admin/firestore'
import { parseStoredGoal, parseStoredNote } from './storedDocs'

const createdAt = Timestamp.fromDate(new Date('2026-11-14T00:00:00Z'))

describe('parseStoredNote', () => {
  it('reads a stored event with its kind', () => {
    expect(
      parseStoredNote('n1', {
        type: 'event',
        text: 'Trip',
        kind: 'outing',
        source: 'app',
        createdAt,
      })
    ).toEqual({
      id: 'n1',
      type: 'event',
      text: 'Trip',
      kind: 'outing',
      source: 'app',
      createdAt: '2026-11-14T00:00:00.000Z',
    })
  })

  it('reads the legacy kind hobby as personal', () => {
    expect(
      parseStoredNote('n1', { type: 'event', text: 'Trip', kind: 'hobby', createdAt }).kind
    ).toBe('personal')
  })

  it('drops a kind stored on a non-event', () => {
    expect(
      parseStoredNote('n1', { type: 'learn', text: 'Tip', kind: 'work', createdAt })
    ).not.toHaveProperty('kind')
  })

  it('reads any source other than api as app', () => {
    expect(parseStoredNote('n1', { type: 'next', text: 'Go', createdAt }).source).toBe('app')
    expect(
      parseStoredNote('n1', { type: 'next', text: 'Go', source: 'cli', createdAt }).source
    ).toBe('app')
    expect(
      parseStoredNote('n1', { type: 'next', text: 'Go', source: 'api', createdAt }).source
    ).toBe('api')
  })

  it('names the doc when createdAt is missing', () => {
    expect(() => parseStoredNote('n1', { type: 'event', text: 'Trip' })).toThrow(
      /^Malformed note n1:/
    )
  })

  it('names the doc when type is unknown', () => {
    expect(() => parseStoredNote('n1', { type: 'idea', text: 'Trip', createdAt })).toThrow(
      /^Malformed note n1:/
    )
  })
})

describe('parseStoredGoal', () => {
  it('maps a stored goal', () => {
    expect(parseStoredGoal('g1', { text: 'Run', source: 'api', createdAt })).toEqual({
      id: 'g1',
      text: 'Run',
      source: 'api',
      createdAt: '2026-11-14T00:00:00.000Z',
    })
  })

  it('treats any source other than api as app', () => {
    expect(parseStoredGoal('g1', { text: 'Run', createdAt }).source).toBe('app')
    expect(parseStoredGoal('g1', { text: 'Run', source: 'cli', createdAt }).source).toBe('app')
  })

  it('names the doc when createdAt is missing', () => {
    expect(() => parseStoredGoal('g1', { text: 'Run' })).toThrow(/^Malformed goal g1:/)
  })

  it('names the doc when text is not a string', () => {
    expect(() => parseStoredGoal('g1', { text: 7, createdAt })).toThrow(/^Malformed goal g1:/)
  })
})
