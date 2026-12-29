import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { initFirebase } from '../config/firebase'
import { addNote, deleteNote, listNotes, updateNote } from './reviews'

const PROJECT_ID = 'demo-owlet-test'
const ISO_MILLIS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/

async function clearFirestore(): Promise<void> {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  )
  expect(res.ok).toBe(true)
}

function stored(path: string) {
  return getFirestore().doc(path).get()
}

beforeAll(() => {
  process.env.FIREBASE_PROJECT_ID = PROJECT_ID
  initFirebase()
})

beforeEach(clearFirestore)

describe('addNote', () => {
  it('stores the note and stamps the review doc', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })

    const review = await stored('reviews/2026-11')
    expect(review.get('year')).toBe(2026)
    expect(review.get('month')).toBe(11)
    expect(review.get('updatedAt')).toBeInstanceOf(Timestamp)

    const doc = await stored(`reviews/2026-11/notes/${note.id}`)
    expect(doc.get('type')).toBe('event')
    expect(doc.get('text')).toBe('Trip')
    expect(doc.get('source')).toBe('app')
    const createdAt = doc.get('createdAt') as Timestamp
    expect(createdAt).toBeInstanceOf(Timestamp)
    expect(note.createdAt).toMatch(ISO_MILLIS)
    expect(note.createdAt).toBe(createdAt.toDate().toISOString())
  })

  it('merges into an existing review doc', async () => {
    await getFirestore().doc('reviews/2026-11').set({ year: 2026, month: 11, extra: 'keep' })

    await addNote(2026, 11, { type: 'learn', text: 'Read', source: 'api' })

    const review = await stored('reviews/2026-11')
    expect(review.get('extra')).toBe('keep')
    expect(review.get('updatedAt')).toBeInstanceOf(Timestamp)
  })
})

describe('listNotes', () => {
  it('returns notes in creation order', async () => {
    await addNote(2026, 11, { type: 'event', text: 'first', source: 'app' })
    await addNote(2026, 11, { type: 'learn', text: 'second', source: 'api' })
    await addNote(2026, 11, { type: 'next', text: 'third', source: 'app' })

    const notes = await listNotes(2026, 11)

    expect(notes.map((n) => n.text)).toEqual(['first', 'second', 'third'])
    expect(notes.map((n) => n.source)).toEqual(['app', 'api', 'app'])
  })

  it('lists a note stored without source as app', async () => {
    await getFirestore()
      .doc('reviews/2026-11/notes/legacy')
      .set({ type: 'event', text: 'old', createdAt: Timestamp.now() })

    const notes = await listNotes(2026, 11)

    expect(notes).toEqual([expect.objectContaining({ id: 'legacy', text: 'old', source: 'app' })])
  })

  it('rejects with the doc id when a stored note has a createdAt that is not a timestamp', async () => {
    await getFirestore()
      .doc('reviews/2026-11/notes/bad')
      .set({ type: 'event', text: 'old', createdAt: '2026-11-01' })

    await expect(listNotes(2026, 11)).rejects.toThrow(/Malformed note bad/)
  })

  it('leaves out a stored note with no createdAt, as the createdAt order does', async () => {
    await getFirestore().doc('reviews/2026-11/notes/bad').set({ type: 'event', text: 'old' })

    expect(await listNotes(2026, 11)).toEqual([])
  })
})

describe('updateNote on a malformed stored note', () => {
  it('rejects with the doc id when the note has no createdAt', async () => {
    await getFirestore().doc('reviews/2026-11/notes/bad').set({ type: 'event', text: 'old' })

    await expect(updateNote(2026, 11, 'bad', { text: 'new' })).rejects.toThrow(/Malformed note bad/)
  })
})

describe('deleteNote', () => {
  it('removes only that note', async () => {
    const keep = await addNote(2026, 11, { type: 'event', text: 'keep', source: 'app' })
    const drop = await addNote(2026, 11, { type: 'event', text: 'drop', source: 'app' })

    await deleteNote(2026, 11, drop.id)

    expect((await stored(`reviews/2026-11/notes/${drop.id}`)).exists).toBe(false)
    expect((await stored(`reviews/2026-11/notes/${keep.id}`)).exists).toBe(true)
  })

  it('reports a note that is not in that month', async () => {
    expect(await deleteNote(2026, 11, 'missing')).toBe('not-found')
  })

  it('reports a note moved to another month and leaves it there', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })
    await updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } })

    expect(await deleteNote(2026, 11, note.id)).toBe('not-found')

    expect((await stored(`reviews/2026-12/notes/${note.id}`)).get('text')).toBe('Trip')
  })

  it('reports a deleted note', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })

    expect(await deleteNote(2026, 11, note.id)).toBe('deleted')
  })

  it('never reports a delete that raced a move as done while the note lives on', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })

    const [moved, deleted] = await Promise.all([
      updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } }),
      deleteNote(2026, 11, note.id),
    ])

    const inDecember = (await stored(`reviews/2026-12/notes/${note.id}`)).exists
    expect((await stored(`reviews/2026-11/notes/${note.id}`)).exists).toBe(false)
    if (deleted === 'deleted') {
      expect(moved).toEqual({ status: 'not-found' })
      expect(inDecember).toBe(false)
    } else {
      expect(moved).toMatchObject({ status: 'updated', month: 12 })
      expect(inDecember).toBe(true)
    }
  })
})

describe('updateNote', () => {
  it('edits in place', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Old', source: 'app' })

    const result = await updateNote(2026, 11, note.id, { text: 'New' })

    expect(result).toEqual({
      status: 'updated',
      year: 2026,
      month: 11,
      note: { ...note, text: 'New' },
    })
    const doc = await stored(`reviews/2026-11/notes/${note.id}`)
    expect(doc.get('text')).toBe('New')
    expect(doc.get('type')).toBe('event')
  })

  it('reports a missing note', async () => {
    const result = await updateNote(2026, 11, 'missing', { text: 'New' })

    expect(result).toEqual({ status: 'not-found' })
    expect((await stored('reviews/2026-11/notes/missing')).exists).toBe(false)
  })

  it('does not bring back a note deleted before the save', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })
    await deleteNote(2026, 11, note.id)

    expect(await updateNote(2026, 11, note.id, { text: 'Trip!' })).toEqual({
      status: 'not-found',
    })
    expect(await updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } })).toEqual({
      status: 'not-found',
    })

    expect((await stored(`reviews/2026-11/notes/${note.id}`)).exists).toBe(false)
    expect((await stored(`reviews/2026-12/notes/${note.id}`)).exists).toBe(false)
  })

  it('leaves no note behind when a save races a delete', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Trip', source: 'app' })

    await Promise.all([
      updateNote(2026, 11, note.id, { text: 'Trip!' }),
      deleteNote(2026, 11, note.id),
    ])

    expect((await stored(`reviews/2026-11/notes/${note.id}`)).exists).toBe(false)
  })

  it('moves a note to another month keeping id, source and createdAt', async () => {
    const note = await addNote(2026, 11, { type: 'next', text: 'Plan', source: 'api' })
    const before = (await stored(`reviews/2026-11/notes/${note.id}`)).get('createdAt') as Timestamp

    const result = await updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } })

    expect(result).toEqual({ status: 'updated', year: 2026, month: 12, note })
    expect((await stored(`reviews/2026-11/notes/${note.id}`)).exists).toBe(false)
    const moved = await stored(`reviews/2026-12/notes/${note.id}`)
    expect(moved.get('source')).toBe('api')
    expect((moved.get('createdAt') as Timestamp).isEqual(before)).toBe(true)
    const target = await stored('reviews/2026-12')
    expect(target.get('year')).toBe(2026)
    expect(target.get('month')).toBe(12)
    expect(target.get('updatedAt')).toBeInstanceOf(Timestamp)
  })

  it('rejects a move when the target id already exists and keeps the source', async () => {
    const note = await addNote(2026, 11, { type: 'event', text: 'Mine', source: 'app' })
    await getFirestore()
      .doc(`reviews/2026-12/notes/${note.id}`)
      .set({ type: 'event', text: 'Theirs', source: 'app', createdAt: Timestamp.now() })

    await expect(
      updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } })
    ).rejects.toMatchObject({ code: 6 })

    expect((await stored(`reviews/2026-11/notes/${note.id}`)).get('text')).toBe('Mine')
    expect((await stored(`reviews/2026-12/notes/${note.id}`)).get('text')).toBe('Theirs')
  })
})

describe('kinds', () => {
  it('stores and lists a kind', async () => {
    await addNote(2026, 11, { type: 'event', text: 'Home', source: 'app', kind: 'family' })

    const notes = await listNotes(2026, 11)

    expect(notes).toEqual([expect.objectContaining({ text: 'Home', kind: 'family' })])
  })

  it('removes the kind field when the type changes to next', async () => {
    const note = await addNote(2026, 11, {
      type: 'event',
      text: 'Ship',
      source: 'app',
      kind: 'work',
    })

    await updateNote(2026, 11, note.id, { type: 'next' })

    const doc = await stored(`reviews/2026-11/notes/${note.id}`)
    expect(doc.get('type')).toBe('next')
    expect(doc.data()).not.toHaveProperty('kind')
  })

  it('keeps a stored hobby as personal through a text edit', async () => {
    const ref = getFirestore().doc('reviews/2026-11/notes/legacy')
    await ref.set({
      type: 'event',
      text: 'Guitar',
      source: 'app',
      createdAt: Timestamp.now(),
      kind: 'hobby',
    })

    expect(await listNotes(2026, 11)).toEqual([
      expect.objectContaining({ id: 'legacy', kind: 'personal' }),
    ])

    await updateNote(2026, 11, 'legacy', { text: 'Bass' })

    expect((await stored('reviews/2026-11/notes/legacy')).get('kind')).toBe('personal')
  })

  it('keeps the kind on a move', async () => {
    const note = await addNote(2026, 11, {
      type: 'event',
      text: 'Zoo',
      source: 'app',
      kind: 'outing',
    })

    await updateNote(2026, 11, note.id, { moveTo: { year: 2026, month: 12 } })

    expect((await stored(`reviews/2026-12/notes/${note.id}`)).get('kind')).toBe('outing')
  })
})
