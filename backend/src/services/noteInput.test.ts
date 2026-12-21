import { describe, it, expect } from 'vitest'
import {
  normalizeNoteText,
  parseNoteId,
  parseNoteInput,
  parseNoteUpdate,
  parseYear,
  parseYearMonth,
} from './noteInput'

describe('parseYearMonth', () => {
  it('accepts numbers and numeric strings', () => {
    expect(parseYearMonth(2026, 11)).toEqual({ year: 2026, month: 11 })
    expect(parseYearMonth('2026', '11')).toEqual({ year: 2026, month: 11 })
  })

  it.each([
    ['1999', '1'],
    ['2101', '1'],
    ['2026', '0'],
    ['2026', '13'],
    ['abcd', '1'],
    ['2026', '1.5'],
  ])('rejects %s/%s', (year, month) => {
    expect(parseYearMonth(year, month)).toBeNull()
  })
})

describe('parseYear', () => {
  it('accepts numbers and numeric strings', () => {
    expect(parseYear(2027)).toBe(2027)
    expect(parseYear('2027')).toBe(2027)
  })

  it.each(['1999', '2101', '2027.5', 'abcd', ''])('rejects %j', (year) => {
    expect(parseYear(year)).toBeNull()
  })
})

describe('normalizeNoteText', () => {
  it.each([
    ['a\r\nb', 'a\nb'],
    ['a\rb', 'a\nb'],
    ['  \n a\nb \n\n', 'a\nb'],
    ['a\n\n\nb', 'a\n\nb'],
    ['a\n\n\n\n\nb', 'a\n\nb'],
    ['a\n \n\t\n  \nb', 'a\n\nb'],
    ['a\r\n\r\n\r\nb', 'a\n\nb'],
    ['a\n\nb', 'a\n\nb'],
    ['head\n  - sub', 'head\n  - sub'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeNoteText(input)).toBe(expected)
  })
})

describe('parseNoteInput', () => {
  it('trims the text', () => {
    expect(parseNoteInput({ type: 'event', text: '  Trip  ' })).toEqual({
      ok: true,
      type: 'event',
      text: 'Trip',
    })
  })

  it('accepts exactly 500 characters', () => {
    expect(parseNoteInput({ type: 'learn', text: 'x'.repeat(500) }).ok).toBe(true)
  })

  it('keeps line breaks', () => {
    expect(parseNoteInput({ type: 'event', text: 'two\nlines' })).toEqual({
      ok: true,
      type: 'event',
      text: 'two\nlines',
    })
  })

  it('counts a line break as one character', () => {
    expect(
      parseNoteInput({ type: 'event', text: 'x'.repeat(250) + '\n' + 'x'.repeat(249) }).ok
    ).toBe(true)
    expect(
      parseNoteInput({ type: 'event', text: 'x'.repeat(250) + '\n' + 'x'.repeat(250) })
    ).toEqual({ ok: false, error: 'Invalid text' })
  })

  it('checks the length after normalizing', () => {
    const raw = 'x'.repeat(249) + '\r\n\r\n\r\n\r\n' + 'x'.repeat(249)
    expect(parseNoteInput({ type: 'event', text: raw })).toEqual({
      ok: true,
      type: 'event',
      text: 'x'.repeat(249) + '\n\n' + 'x'.repeat(249),
    })
  })

  it.each([
    [{ type: 'idea', text: 'x' }, 'Invalid type'],
    [{ text: 'x' }, 'Invalid type'],
    [{ type: 'event', text: '   ' }, 'Invalid text'],
    [{ type: 'event' }, 'Invalid text'],
    [{ type: 'event', text: 42 }, 'Invalid text'],
    [{ type: 'event', text: '\n \r\n\t' }, 'Invalid text'],
    [{ type: 'event', text: 'x'.repeat(501) }, 'Invalid text'],
  ])('rejects %j', (input, error) => {
    expect(parseNoteInput(input)).toEqual({ ok: false, error })
  })
})

describe('parseNoteId', () => {
  it('accepts a plain id', () => {
    expect(parseNoteId('n1')).toBe('n1')
  })

  it.each(['', 'a/b', 42, undefined])('rejects %j', (id) => {
    expect(parseNoteId(id)).toBeNull()
  })
})

describe('parseNoteUpdate', () => {
  it('accepts each field alone', () => {
    expect(parseNoteUpdate({ text: ' Fixed ' })).toEqual({ ok: true, update: { text: 'Fixed' } })
    expect(parseNoteUpdate({ type: 'next' })).toEqual({ ok: true, update: { type: 'next' } })
    expect(parseNoteUpdate({ moveTo: { year: 2001, month: 9 } })).toEqual({
      ok: true,
      update: { moveTo: { year: 2001, month: 9 } },
    })
  })

  it('accepts all fields together', () => {
    expect(
      parseNoteUpdate({ type: 'event', text: 'Both', moveTo: { year: 2026, month: 12 } })
    ).toEqual({
      ok: true,
      update: { type: 'event', text: 'Both', moveTo: { year: 2026, month: 12 } },
    })
  })

  it.each([{}, { source: 'app' }])('rejects nothing to update: %j', (input) => {
    expect(parseNoteUpdate(input)).toEqual({ ok: false, error: 'Nothing to update' })
  })

  it('drops unknown fields', () => {
    const result = parseNoteUpdate({ text: 'a', source: 'api' })
    expect(result).toEqual({ ok: true, update: { text: 'a' } })
  })

  it.each([
    [{ type: 'todo' }, 'Invalid type'],
    [{ text: '' }, 'Invalid text'],
    [{ text: '   ' }, 'Invalid text'],
    [{ text: 'x'.repeat(501) }, 'Invalid text'],
    [{ moveTo: { year: 1999, month: 1 } }, 'Invalid month'],
    [{ moveTo: { year: 2026, month: 13 } }, 'Invalid month'],
    [{ moveTo: '2026-11' }, 'Invalid month'],
    [{ moveTo: null }, 'Invalid month'],
  ])('rejects a present but invalid field: %j', (input, error) => {
    expect(parseNoteUpdate(input)).toEqual({ ok: false, error })
  })

  it('normalizes line breaks', () => {
    expect(parseNoteUpdate({ text: 'a\r\nb' })).toEqual({ ok: true, update: { text: 'a\nb' } })
  })

  it('accepts exactly 500 characters', () => {
    const text = 'x'.repeat(500)
    expect(parseNoteUpdate({ text })).toEqual({ ok: true, update: { text } })
  })
})

describe('parseNoteInput kind', () => {
  it('accepts a kind on an event', () => {
    expect(parseNoteInput({ type: 'event', text: 'Dinner', kind: 'party' })).toEqual({
      ok: true,
      type: 'event',
      text: 'Dinner',
      kind: 'party',
    })
  })

  it.each(['personal', 'dev'])('accepts %s on an event', (kind) => {
    expect(parseNoteInput({ type: 'event', text: 'x', kind })).toEqual({
      ok: true,
      type: 'event',
      text: 'x',
      kind,
    })
  })

  it('leaves kind out when not given', () => {
    expect(parseNoteInput({ type: 'event', text: 'x' })).toEqual({
      ok: true,
      type: 'event',
      text: 'x',
    })
  })

  it.each([
    { type: 'event', text: 'x', kind: 'idea' },
    { type: 'event', text: 'x', kind: null },
    { type: 'event', text: 'x', kind: 'Party' },
    { type: 'event', text: 'x', kind: 'trip' },
    { type: 'event', text: 'x', kind: 'hobby' },
    { type: 'event', text: 'x', kind: 'Dev' },
    { type: 'learn', text: 'x', kind: 'dev' },
    { type: 'learn', text: 'x', kind: 'outing' },
    { type: 'next', text: 'x', kind: 'work' },
  ])('rejects %j', (input) => {
    expect(parseNoteInput(input)).toEqual({ ok: false, error: 'Invalid kind' })
  })
})

describe('parseNoteUpdate kind', () => {
  it.each([
    [{ kind: 'outing' }, { kind: 'outing' }],
    [{ kind: null }, { kind: null }],
    [{ kind: 'personal' }, { kind: 'personal' }],
    [{ kind: 'dev' }, { kind: 'dev' }],
    [
      { type: 'event', kind: 'family' },
      { type: 'event', kind: 'family' },
    ],
    [
      { type: 'learn', kind: null },
      { type: 'learn', kind: null },
    ],
  ])('accepts %j', (input, update) => {
    expect(parseNoteUpdate(input)).toEqual({ ok: true, update })
  })

  it.each([
    { kind: 'idea' },
    { kind: 1 },
    { kind: 'trip' },
    { kind: 'hobby' },
    { type: 'learn', kind: 'outing' },
    { type: 'next', kind: 'work' },
  ])('rejects %j', (input) => {
    expect(parseNoteUpdate(input)).toEqual({ ok: false, error: 'Invalid kind' })
  })
})
