import { describe, expect, it } from 'vitest'
import { KINDS, NOTE_KINDS, applyUpdate, replaceNote } from './notes'
import type { Note } from './notes'

const note = (id: string, createdAt: string, extra: Partial<Note> = {}): Note => ({
  id,
  type: 'event',
  text: id,
  source: 'app',
  createdAt,
  ...extra,
})

const a = note('a', '2026-11-01T00:00:00Z')
const b = note('b', '2026-11-02T00:00:00Z')
describe('replaceNote', () => {
  it('replaces in place and never adds', () => {
    const edited = note('b', b.createdAt, { text: 'edited' })
    expect(replaceNote([a, b], edited)).toEqual([a, edited])
    expect(replaceNote([a], b)).toEqual([a])
  })
})

describe('KINDS', () => {
  it('labels the six kinds in order', () => {
    expect(KINDS).toEqual({
      party: { label: 'Party', emoji: '🍻' },
      work: { label: 'Work', emoji: '💼' },
      family: { label: 'Family', emoji: '👨‍👩‍👧' },
      outing: { label: 'Outing', emoji: '🎡' },
      personal: { label: 'Personal', emoji: '🎨' },
      dev: { label: 'Dev', emoji: '💻' },
    })
    expect(Object.keys(KINDS)).toEqual([...NOTE_KINDS])
  })
})

describe('applyUpdate', () => {
  const party = note('p', '2026-11-01T00:00:00Z', { kind: 'party' })

  it('keeps the kind on a text edit', () => {
    expect(applyUpdate(party, { text: 'x' })).toEqual({ ...party, text: 'x' })
  })

  it('sets a kind', () => {
    expect(applyUpdate(party, { kind: 'outing' }).kind).toBe('outing')
  })

  it('drops the kind on null', () => {
    expect(applyUpdate(party, { kind: null })).not.toHaveProperty('kind')
  })

  it('drops the kind when the type leaves event', () => {
    const learn = applyUpdate(party, { type: 'learn', kind: null })
    expect(learn.type).toBe('learn')
    expect(learn).not.toHaveProperty('kind')
    expect(applyUpdate(party, { type: 'learn' })).not.toHaveProperty('kind')
  })
})
