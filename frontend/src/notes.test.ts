import { describe, expect, it } from 'vitest'
import { KINDS, NOTE_KINDS, applyRefresh, applyUpdate, replaceNote } from './notes'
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
const c = note('c', '2026-11-03T00:00:00Z')
const none = { added: new Set<string>(), deleted: new Set<string>(), edited: new Set<string>() }

describe('applyRefresh', () => {
  it('takes the server list', () => {
    expect(applyRefresh([a, b], [a, c], none)).toEqual([a, c])
  })

  it('keeps a note added during the refresh', () => {
    expect(applyRefresh([a, b], [a], { ...none, added: new Set(['b']) })).toEqual([a, b])
  })

  it('hides a note deleted locally', () => {
    expect(applyRefresh([a], [a, b], { ...none, deleted: new Set(['b']) })).toEqual([a])
  })

  it('sorts by createdAt', () => {
    expect(applyRefresh([], [c, a], none)).toEqual([a, c])
  })

  it("keeps the server's source", () => {
    const fromApi = note('a', a.createdAt, { source: 'api' })
    expect(applyRefresh([a], [fromApi], none)[0].source).toBe('api')
  })

  it('keeps the local copy of a note edited during the refresh', () => {
    const edited = note('a', a.createdAt, { text: 'edited' })
    expect(applyRefresh([edited], [a, b], { ...none, edited: new Set(['a']) })).toEqual([edited, b])
  })

  it('does not bring back an edited note that is no longer on screen', () => {
    expect(applyRefresh([], [b], { ...none, edited: new Set(['a']) })).toEqual([b])
  })

  it('lets a delete win over an edit', () => {
    const edited = note('a', a.createdAt, { text: 'edited' })
    const local = { ...none, edited: new Set(['a']), deleted: new Set(['a']) }
    expect(applyRefresh([edited], [a], local)).toEqual([])
  })

  it('keeps createdAt order when an edit changes the type', () => {
    const edited = note('a', a.createdAt, { type: 'learn' })
    expect(applyRefresh([edited, b], [a, b], { ...none, edited: new Set(['a']) })).toEqual([
      edited,
      b,
    ])
  })
})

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
