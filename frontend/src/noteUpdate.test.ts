import { describe, expect, it } from 'vitest'
import { buildNoteUpdate } from './noteUpdate'
import type { Note } from './notes'

const november = { year: 2026, month: 11 }
const trip: Note = {
  id: 'n1',
  type: 'event',
  text: 'Trip',
  kind: 'outing',
  source: 'app',
  createdAt: '2026-11-01T00:00:00.000Z',
}
const unchanged = { type: trip.type, text: trip.text, kind: trip.kind ?? null, month: november }

describe('buildNoteUpdate', () => {
  it('returns null when nothing changed', () => {
    expect(buildNoteUpdate(trip, unchanged, november)).toBeNull()
  })

  it('sends only the changed text', () => {
    expect(buildNoteUpdate(trip, { ...unchanged, text: 'New' }, november)).toEqual({
      text: 'New',
    })
  })

  it('sends the changed type', () => {
    expect(buildNoteUpdate(trip, { ...unchanged, type: 'learn' }, november)).toEqual({
      type: 'learn',
    })
  })

  it('sends kind null when a kind is cleared', () => {
    expect(buildNoteUpdate(trip, { ...unchanged, kind: null }, november)).toEqual({ kind: null })
  })

  it('treats no kind on the note as kind null', () => {
    const learn: Note = { ...trip, type: 'learn', kind: undefined }
    const input = { type: learn.type, text: learn.text, kind: null, month: november }
    expect(buildNoteUpdate(learn, input, november)).toBeNull()
  })

  it('adds moveTo when the month differs', () => {
    const december = { year: 2026, month: 12 }
    expect(buildNoteUpdate(trip, { ...unchanged, month: december }, november)).toEqual({
      moveTo: december,
    })
  })

  it('adds moveTo when only the year differs', () => {
    const nextNovember = { year: 2027, month: 11 }
    expect(buildNoteUpdate(trip, { ...unchanged, month: nextNovember }, november)).toEqual({
      moveTo: nextNovember,
    })
  })
})
