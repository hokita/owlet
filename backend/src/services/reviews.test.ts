import { describe, it, expect, vi, beforeEach } from 'vitest'

const serverTimestamp = { sentinel: 'serverTimestamp' }
const deleteSentinel = { sentinel: 'delete' }

const get = vi.fn()
const orderBy = vi.fn(() => ({ get }))
const deleteDoc = vi.fn()
const batch = { set: vi.fn(), commit: vi.fn() }
const tx = { get: vi.fn(), update: vi.fn(), delete: vi.fn(), set: vi.fn(), create: vi.fn() }

function docRef(path: string) {
  return {
    path,
    id: path.split('/').pop(),
    delete: (precondition?: object) => deleteDoc(path, precondition),
    collection: (name: string) => collectionRef(`${path}/${name}`),
  }
}

function collectionRef(path: string) {
  return {
    path,
    orderBy: (field: string, dir: string) => {
      orderBy(path, field, dir)
      return { get }
    },
    doc: (id?: string) => docRef(`${path}/${id ?? 'new-id'}`),
  }
}

vi.mock('firebase-admin/firestore', async (importOriginal) => ({
  getFirestore: () => ({
    collection: collectionRef,
    batch: () => batch,
    runTransaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  }),
  FieldValue: { serverTimestamp: () => serverTimestamp, delete: () => deleteSentinel },
  Timestamp: (await importOriginal<typeof import('firebase-admin/firestore')>()).Timestamp,
}))

import { Timestamp } from 'firebase-admin/firestore'
import { addNote, deleteNote, listNotes, updateNote } from './reviews'

const now = Timestamp.fromDate(new Date('2026-11-14T01:02:03.000Z'))
vi.spyOn(Timestamp, 'now').mockReturnValue(now)

describe('listNotes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reads the month notes in creation order', async () => {
    get.mockResolvedValue({
      docs: [
        {
          id: 'n1',
          data: () => ({ type: 'event', text: 'Trip', createdAt: now }),
        },
        {
          id: 'n2',
          data: () => ({ type: 'next', text: 'Read', createdAt: now, source: 'api' }),
        },
      ],
    })

    const notes = await listNotes(2026, 3)

    expect(orderBy).toHaveBeenCalledWith('reviews/2026-03/notes', 'createdAt', 'asc')
    expect(notes).toEqual([
      {
        id: 'n1',
        type: 'event',
        text: 'Trip',
        source: 'app',
        createdAt: '2026-11-14T01:02:03.000Z',
      },
      {
        id: 'n2',
        type: 'next',
        text: 'Read',
        source: 'api',
        createdAt: '2026-11-14T01:02:03.000Z',
      },
    ])
  })
})

describe('addNote', () => {
  beforeEach(() => vi.clearAllMocks())

  it('writes the review and the note in one batch', async () => {
    const note = await addNote(2026, 11, { type: 'learn', text: 'Firestore', source: 'api' })

    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-11' }),
      { year: 2026, month: 11, updatedAt: serverTimestamp },
      { merge: true }
    )
    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-11/notes/new-id' }),
      { type: 'learn', text: 'Firestore', source: 'api', createdAt: now }
    )
    expect(batch.commit).toHaveBeenCalled()
    expect(note).toEqual({
      id: 'new-id',
      type: 'learn',
      text: 'Firestore',
      source: 'api',
      createdAt: '2026-11-14T01:02:03.000Z',
    })
  })
})

describe('deleteNote', () => {
  beforeEach(() => vi.clearAllMocks())

  it('deletes the note doc only if it exists', async () => {
    deleteDoc.mockResolvedValue(undefined)
    expect(await deleteNote(2026, 1, 'n9')).toBe('deleted')
    expect(deleteDoc).toHaveBeenCalledWith('reviews/2026-01/notes/n9', { exists: true })
  })

  it('reports a note that is not there', async () => {
    deleteDoc.mockRejectedValue(Object.assign(new Error('no entity'), { code: 5 }))
    expect(await deleteNote(2026, 1, 'n9')).toBe('not-found')
  })

  it('passes on other Firestore errors', async () => {
    deleteDoc.mockRejectedValue(Object.assign(new Error('unavailable'), { code: 14 }))
    await expect(deleteNote(2026, 1, 'n9')).rejects.toThrow('unavailable')
  })
})

describe('updateNote', () => {
  const stored = { type: 'event', text: 'Trip', source: 'api', createdAt: now }
  const path = 'reviews/2026-11/notes/n1'

  function stubStored(data: Record<string, unknown> | null) {
    tx.get.mockImplementation(async (ref: { path: string }) => ({
      exists: data !== null && ref.path === path,
      data: () => data ?? undefined,
    }))
  }

  beforeEach(() => {
    vi.clearAllMocks()
    stubStored(stored)
  })

  it('updates text and type in place', async () => {
    const result = await updateNote(2026, 11, 'n1', { text: 'Trip!', type: 'learn' })

    expect(tx.update).toHaveBeenCalledWith(expect.objectContaining({ path }), {
      text: 'Trip!',
      type: 'learn',
    })
    expect(tx.delete).not.toHaveBeenCalled()
    expect(tx.set).not.toHaveBeenCalled()
    expect(tx.create).not.toHaveBeenCalled()
    expect(result).toEqual({
      status: 'updated',
      year: 2026,
      month: 11,
      note: {
        id: 'n1',
        type: 'learn',
        text: 'Trip!',
        source: 'api',
        createdAt: '2026-11-14T01:02:03.000Z',
      },
    })
  })

  it('updates only the fields given', async () => {
    const result = await updateNote(2026, 11, 'n1', { text: 'x' })

    expect(tx.update).toHaveBeenCalledWith(expect.objectContaining({ path }), { text: 'x' })
    expect(result).toMatchObject({ status: 'updated', note: { type: 'event', text: 'x' } })
  })

  it('moves to another month with the same id, createdAt and source', async () => {
    const result = await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })

    expect(tx.delete).toHaveBeenCalledWith(expect.objectContaining({ path }))
    expect(tx.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-12' }),
      { year: 2026, month: 12, updatedAt: serverTimestamp },
      { merge: true }
    )
    expect(tx.create).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-12/notes/n1' }),
      { type: 'event', text: 'Trip', source: 'api', createdAt: now }
    )
    expect(tx.update).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      status: 'updated',
      year: 2026,
      month: 12,
      note: { id: 'n1' },
    })
  })

  it('a move without stored source writes app', async () => {
    stubStored({ type: 'event', text: 'Trip', createdAt: now })

    await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })

    expect(tx.create).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-12/notes/n1' }),
      { type: 'event', text: 'Trip', source: 'app', createdAt: now }
    )
  })

  it('moving to the same month updates in place', async () => {
    await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 11 }, text: 'y' })

    expect(tx.update).toHaveBeenCalledWith(expect.objectContaining({ path }), { text: 'y' })
    expect(tx.delete).not.toHaveBeenCalled()
    expect(tx.create).not.toHaveBeenCalled()
  })

  it('a same-month move with nothing else writes nothing', async () => {
    const result = await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 11 } })

    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.delete).not.toHaveBeenCalled()
    expect(tx.set).not.toHaveBeenCalled()
    expect(tx.create).not.toHaveBeenCalled()
    expect(result).toEqual({
      status: 'updated',
      year: 2026,
      month: 11,
      note: {
        id: 'n1',
        type: 'event',
        text: 'Trip',
        source: 'api',
        createdAt: '2026-11-14T01:02:03.000Z',
      },
    })
  })

  it('reports not-found and writes nothing when the note does not exist', async () => {
    stubStored(null)

    expect(await updateNote(2026, 11, 'n1', { text: 'x' })).toEqual({ status: 'not-found' })
    expect(await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })).toEqual({
      status: 'not-found',
    })
    expect(tx.update).not.toHaveBeenCalled()
    expect(tx.delete).not.toHaveBeenCalled()
    expect(tx.set).not.toHaveBeenCalled()
    expect(tx.create).not.toHaveBeenCalled()
  })
})

describe('kinds', () => {
  const path = 'reviews/2026-11/notes/n1'
  const ref = expect.objectContaining({ path })

  function stubStored(data: Record<string, unknown>) {
    tx.get.mockImplementation(async (r: { path: string }) => ({
      exists: r.path === path,
      data: () => data,
    }))
  }

  beforeEach(() => vi.clearAllMocks())

  it('addNote writes the kind when given', async () => {
    const note = await addNote(2026, 11, {
      type: 'event',
      text: 'Dinner',
      source: 'app',
      kind: 'party',
    })

    expect(batch.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'reviews/2026-11/notes/new-id' }),
      { type: 'event', text: 'Dinner', source: 'app', createdAt: now, kind: 'party' }
    )
    expect(note.kind).toBe('party')
  })

  it('addNote writes no kind key without one', async () => {
    await addNote(2026, 11, { type: 'event', text: 'Dinner', source: 'app' })

    const written = batch.set.mock.calls[1][1]
    expect(written).not.toHaveProperty('kind')
  })

  it('listNotes returns only valid kinds on events', async () => {
    get.mockResolvedValue({
      docs: [
        { id: 'a', data: () => ({ type: 'event', text: 'a', createdAt: now, kind: 'outing' }) },
        { id: 'b', data: () => ({ type: 'event', text: 'b', createdAt: now, kind: 'idea' }) },
        { id: 'c', data: () => ({ type: 'learn', text: 'c', createdAt: now, kind: 'outing' }) },
      ],
    })

    const [a, b, c] = await listNotes(2026, 11)

    expect(a.kind).toBe('outing')
    expect(b).not.toHaveProperty('kind')
    expect(c).not.toHaveProperty('kind')
  })

  it('listNotes reads a stored hobby event as personal', async () => {
    get.mockResolvedValue({
      docs: [
        { id: 'a', data: () => ({ type: 'event', text: 'a', createdAt: now, kind: 'hobby' }) },
        { id: 'b', data: () => ({ type: 'event', text: 'b', createdAt: now, kind: 'dev' }) },
        { id: 'c', data: () => ({ type: 'learn', text: 'c', createdAt: now, kind: 'hobby' }) },
      ],
    })

    const [a, b, c] = await listNotes(2026, 11)

    expect(a.kind).toBe('personal')
    expect(b.kind).toBe('dev')
    expect(c).not.toHaveProperty('kind')
  })

  describe('on a stored hobby event', () => {
    beforeEach(() =>
      stubStored({ type: 'event', text: 'Guitar', source: 'app', createdAt: now, kind: 'hobby' })
    )

    it('writes personal on a text edit', async () => {
      const result = await updateNote(2026, 11, 'n1', { text: 'Bass' })

      expect(tx.update).toHaveBeenCalledWith(ref, { text: 'Bass', kind: 'personal' })
      expect(result).toMatchObject({ status: 'updated', note: { kind: 'personal' } })
    })

    it('writes personal on a move', async () => {
      await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })

      expect(tx.create).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'reviews/2026-12/notes/n1' }),
        { type: 'event', text: 'Guitar', source: 'app', createdAt: now, kind: 'personal' }
      )
    })

    it('clears it with null', async () => {
      await updateNote(2026, 11, 'n1', { kind: null })

      expect(tx.update).toHaveBeenCalledWith(ref, { kind: deleteSentinel })
    })

    it('sets dev', async () => {
      const result = await updateNote(2026, 11, 'n1', { kind: 'dev' })

      expect(tx.update).toHaveBeenCalledWith(ref, { kind: 'dev' })
      expect(result).toMatchObject({ status: 'updated', note: { kind: 'dev' } })
    })
  })

  describe('on a stored party event', () => {
    beforeEach(() =>
      stubStored({ type: 'event', text: 'Dinner', source: 'app', createdAt: now, kind: 'party' })
    )

    it('sets a new kind', async () => {
      const result = await updateNote(2026, 11, 'n1', { kind: 'outing' })

      expect(tx.update).toHaveBeenCalledWith(ref, { kind: 'outing' })
      expect(result).toMatchObject({ status: 'updated', note: { kind: 'outing' } })
    })

    it('clears the kind with null', async () => {
      const result = await updateNote(2026, 11, 'n1', { kind: null })

      expect(tx.update).toHaveBeenCalledWith(ref, { kind: deleteSentinel })
      expect(result).toMatchObject({ status: 'updated' })
      expect(result.status === 'updated' && result.note).not.toHaveProperty('kind')
    })

    it('clears the kind when the type changes to learn', async () => {
      const result = await updateNote(2026, 11, 'n1', { type: 'learn' })

      expect(tx.update).toHaveBeenCalledWith(ref, { type: 'learn', kind: deleteSentinel })
      expect(result.status === 'updated' && result.note).not.toHaveProperty('kind')
    })

    it('keeps the kind on a text edit', async () => {
      const result = await updateNote(2026, 11, 'n1', { text: 'x' })

      expect(tx.update).toHaveBeenCalledWith(ref, { text: 'x' })
      expect(result).toMatchObject({ status: 'updated', note: { kind: 'party' } })
    })

    it('keeps the kind on a move', async () => {
      await updateNote(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })

      expect(tx.create).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'reviews/2026-12/notes/n1' }),
        { type: 'event', text: 'Dinner', source: 'app', createdAt: now, kind: 'party' }
      )
    })

    it('drops the kind on a move that makes it a learn', async () => {
      await updateNote(2026, 11, 'n1', { type: 'learn', moveTo: { year: 2026, month: 12 } })

      expect(tx.create).toHaveBeenCalledWith(
        expect.objectContaining({ path: 'reviews/2026-12/notes/n1' }),
        { type: 'learn', text: 'Dinner', source: 'app', createdAt: now }
      )
    })
  })

  describe('on a stored learn note', () => {
    beforeEach(() => stubStored({ type: 'learn', text: 'Read', source: 'app', createdAt: now }))

    it('rejects a kind and writes nothing', async () => {
      const result = await updateNote(2026, 11, 'n1', { kind: 'outing' })

      expect(result).toEqual({ status: 'kind-needs-event' })
      expect(tx.update).not.toHaveBeenCalled()
      expect(tx.delete).not.toHaveBeenCalled()
      expect(tx.create).not.toHaveBeenCalled()
    })

    it('treats clearing a missing kind as nothing to write', async () => {
      const result = await updateNote(2026, 11, 'n1', { kind: null })

      expect(result).toMatchObject({ status: 'updated' })
      expect(tx.update).not.toHaveBeenCalled()
    })

    it('accepts a kind together with type event', async () => {
      const result = await updateNote(2026, 11, 'n1', { type: 'event', kind: 'outing' })

      expect(tx.update).toHaveBeenCalledWith(ref, { type: 'event', kind: 'outing' })
      expect(result).toMatchObject({ status: 'updated', note: { type: 'event', kind: 'outing' } })
    })
  })
})
