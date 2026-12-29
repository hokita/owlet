import { describe, it, expect } from 'vitest'
import { MAX_GOAL_TEXT } from '../domain'
import { goalKey, parseGoalId, parseGoalText, parseGoalUpdate } from './goalInput'

describe('parseGoalText', () => {
  it('normalizes like note text', () => {
    expect(parseGoalText('  Run\r\n')).toBe('Run')
    expect(parseGoalText('a\r\n\r\n\r\nb')).toBe('a\n\nb')
  })

  it('accepts up to 200 characters', () => {
    expect(MAX_GOAL_TEXT).toBe(200)
    expect(parseGoalText('x'.repeat(200))).toBe('x'.repeat(200))
    expect(parseGoalText(` ${'x'.repeat(200)} `)).toBe('x'.repeat(200))
  })

  it.each([['x'.repeat(201)], [''], ['   '], [5], [null], [undefined]])('rejects %j', (text) => {
    expect(parseGoalText(text)).toBeNull()
  })
})

describe('parseGoalUpdate', () => {
  it('returns the normalized text', () => {
    expect(parseGoalUpdate({ text: ' Run more ' })).toEqual({ ok: true, text: 'Run more' })
  })

  it('needs something to update', () => {
    expect(parseGoalUpdate({})).toEqual({ ok: false, error: 'Nothing to update' })
  })

  it('rejects invalid text', () => {
    expect(parseGoalUpdate({ text: '' })).toEqual({ ok: false, error: 'Invalid text' })
    expect(parseGoalUpdate({ text: 'x'.repeat(201) })).toEqual({
      ok: false,
      error: 'Invalid text',
    })
  })
})

describe('parseGoalId', () => {
  it('accepts an id and rejects empty or slashed ones', () => {
    expect(parseGoalId('g1')).toBe('g1')
    expect(parseGoalId('')).toBeNull()
    expect(parseGoalId('a/b')).toBeNull()
    expect(parseGoalId(3)).toBeNull()
  })
})

describe('goalKey', () => {
  it('ignores case and surrounding space', () => {
    expect(goalKey(' Read 24 Books ')).toBe('read 24 books')
    expect(goalKey('Read 24 books')).toBe(goalKey('read 24 BOOKS'))
  })

  it('keeps inner text differences', () => {
    expect(goalKey('Read 24 books')).not.toBe(goalKey('Read 25 books'))
  })
})
