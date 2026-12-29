import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi } = vi.hoisted(() => ({
  mockApi: {
    getReview: vi.fn(),
    addNote: vi.fn(),
    deleteNote: vi.fn(),
    updateNote: vi.fn(),
  },
}))

vi.mock('./api', () => ({ api: mockApi }))

import { ApiError } from './apiError'
import { createNoteStores } from './notesStore'
import type { Note } from './notes'

const november = { year: 2026, month: 11 }
const december = { year: 2026, month: 12 }
const trip: Note = {
  id: 'n1',
  type: 'event',
  text: 'Trip',
  source: 'app',
  createdAt: '2026-11-01T00:00:00.000Z',
}

function defer<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getReview.mockImplementation(async (ym) => ({ ...ym, notes: [trip] }))
  mockApi.deleteNote.mockResolvedValue(undefined)
})

describe('note stores', () => {
  it('keeps one store per month', () => {
    const stores = createNoteStores()
    expect(stores.get({ ...november })).toBe(stores.get(november))
    expect(stores.get(december)).not.toBe(stores.get(november))
  })

  it("refuses to delete a note while it's saving", async () => {
    const stores = createNoteStores()
    const store = stores.get(november)
    await store.refresh()
    const save = defer<Note>()
    mockApi.updateNote.mockReturnValue(save.promise)

    const saved = store.save(trip, { text: 'Trip!' })
    store.remove(store.getState().notes[0])
    expect(store.getState().pendingDelete).toBeNull()
    expect(store.getState().notes.map((n) => n.text)).toEqual(['Trip!'])

    save.resolve({ ...trip, text: 'Trip!' })
    expect(await saved).toBe('saved')
    store.remove(store.getState().notes[0])
    expect(store.getState().pendingDelete).toEqual({ ...trip, text: 'Trip!' })
  })

  it('hands a moved note to the month it moved to', async () => {
    const stores = createNoteStores()
    const source = stores.get(november)
    await source.refresh()

    mockApi.updateNote.mockResolvedValue(trip)
    expect(await source.save(trip, { moveTo: december })).toBe('moved')

    expect(source.getState().notes).toEqual([])
    expect(stores.get(december).getState().notes).toEqual([trip])
  })

  describe("a month's first load", () => {
    it('drops a note moved in earlier that the server no longer has there', async () => {
      const stores = createNoteStores()
      const source = stores.get(november)
      await source.refresh()
      mockApi.updateNote.mockResolvedValue(trip)
      expect(await source.save(trip, { moveTo: december })).toBe('moved')
      const target = stores.get(december)
      expect(target.getState().notes).toEqual([trip])

      mockApi.getReview.mockResolvedValue({ ...december, notes: [] })
      await target.refresh()
      expect(target.getState().notes).toEqual([])
    })

    it('keeps a note that moves in while the load is in flight', async () => {
      const stores = createNoteStores()
      const source = stores.get(november)
      await source.refresh()
      const target = stores.get(december)
      const review = defer<{ year: number; month: number; notes: Note[] }>()
      mockApi.getReview.mockReturnValueOnce(review.promise)
      const loading = target.refresh()

      mockApi.updateNote.mockResolvedValue(trip)
      expect(await source.save(trip, { moveTo: december })).toBe('moved')
      review.resolve({ ...december, notes: [] })
      await loading
      expect(target.getState().notes).toEqual([trip])
    })

    it('keeps a note added while the load is in flight', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      const review = defer<{ year: number; month: number; notes: Note[] }>()
      mockApi.getReview.mockReturnValueOnce(review.promise)
      const loading = store.refresh()

      mockApi.addNote.mockResolvedValue(trip)
      await store.add({ type: 'event', text: 'Trip' })
      review.resolve({ ...november, notes: [] })
      await loading
      expect(store.getState().notes).toEqual([trip])
    })
  })

  describe('when a move answers after the note changed in its new month', () => {
    async function moveAnsweringLate() {
      const stores = createNoteStores()
      const source = stores.get(november)
      const target = stores.get(december)
      mockApi.getReview.mockImplementation(async (ym) => ({
        ...ym,
        notes: ym.month === 11 ? [trip] : [],
      }))
      await Promise.all([source.refresh(), target.refresh()])
      const move = defer<Note>()
      mockApi.updateNote.mockReturnValueOnce(move.promise)
      const moved = source.save(trip, { moveTo: december })
      mockApi.getReview.mockResolvedValue({ ...december, notes: [trip] })
      await target.refresh()
      expect(target.getState().notes).toEqual([trip])
      return { target, moved, answer: () => move.resolve(trip) }
    }

    it('keeps the newer edit', async () => {
      const { target, moved, answer } = await moveAnsweringLate()
      const edited = { ...trip, text: 'Trip!' }
      mockApi.updateNote.mockResolvedValueOnce(edited)
      expect(await target.save(trip, { text: 'Trip!' })).toBe('saved')

      answer()
      expect(await moved).toBe('moved')
      expect(target.getState().notes).toEqual([edited])
    })

    it('keeps a pending delete', async () => {
      const { target, moved, answer } = await moveAnsweringLate()
      target.remove(trip)

      answer()
      await moved
      expect(target.getState().notes).toEqual([])
      expect(target.getState().pendingDelete).toEqual(trip)
    })

    it('keeps a finished delete', async () => {
      const { target, moved, answer } = await moveAnsweringLate()
      target.remove(trip)
      await target.flush()

      answer()
      await moved
      expect(target.getState().notes).toEqual([])
    })

    it('keeps a note moved on to another month out', async () => {
      const { target, moved, answer } = await moveAnsweringLate()
      mockApi.updateNote.mockResolvedValueOnce(trip)
      expect(await target.save(trip, { moveTo: { year: 2027, month: 1 } })).toBe('moved')

      answer()
      await moved
      expect(target.getState().notes).toEqual([])
    })
  })

  describe('when a load saw a moved note and a later load sees it gone', () => {
    it('keeps it gone when the move answers late', async () => {
      const stores = createNoteStores()
      const source = stores.get(november)
      const target = stores.get(december)
      mockApi.getReview.mockImplementation(async (ym) => ({
        ...ym,
        notes: ym.month === 11 ? [trip] : [],
      }))
      await Promise.all([source.refresh(), target.refresh()])
      const move = defer<Note>()
      mockApi.updateNote.mockReturnValueOnce(move.promise)
      const moved = source.save(trip, { moveTo: december })

      mockApi.getReview.mockResolvedValue({ ...december, notes: [trip] })
      await target.refresh()
      expect(target.getState().notes).toEqual([trip])
      mockApi.getReview.mockResolvedValue({ ...december, notes: [] })
      await target.refresh()
      expect(target.getState().notes).toEqual([])

      move.resolve(trip)
      await moved
      expect(target.getState().notes).toEqual([])
    })
  })

  it('refuses to move a note into a month where that note is still changing', async () => {
    const stores = createNoteStores()
    const source = stores.get(november)
    const target = stores.get(december)
    mockApi.getReview.mockImplementation(async (ym) => ({ ...ym, notes: [trip] }))
    await Promise.all([source.refresh(), target.refresh()])
    const deletion = defer<void>()
    mockApi.deleteNote.mockReturnValueOnce(deletion.promise)
    target.remove(trip)
    const sent = target.flush()

    expect(await source.save(trip, { moveTo: december })).toBe('failed')
    expect(mockApi.updateNote).not.toHaveBeenCalled()
    expect(source.getState().notes).toEqual([trip])
    expect(source.getState().error).toBe(
      'Could not move: the note is still changing in December 2026'
    )
    deletion.resolve()
    await sent
  })

  describe('a load during the undo window', () => {
    it('drops the pending delete of a note deleted elsewhere so Undo has nothing to bring back', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      await store.refresh()
      store.remove(trip)

      mockApi.getReview.mockResolvedValue({ ...november, notes: [] })
      await store.refresh()
      expect(store.getState().pendingDelete).toBeNull()
      store.undo()
      expect(store.getState().notes).toEqual([])
      await store.flush()
      expect(mockApi.deleteNote).not.toHaveBeenCalled()
    })

    it('brings back the copy it saw when Undo is pressed', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      await store.refresh()
      store.remove(trip)

      const renamed = { ...trip, text: 'Trip (Muse)' }
      mockApi.getReview.mockResolvedValue({ ...november, notes: [renamed] })
      await store.refresh()
      store.undo()
      expect(store.getState().notes).toEqual([renamed])
    })
  })

  it('treats a save rejected with an ApiError 404 as a note that no longer exists', async () => {
    const stores = createNoteStores()
    const store = stores.get(november)
    await store.refresh()
    mockApi.updateNote.mockRejectedValue(new ApiError(404))

    expect(await store.save(trip, { text: 'Trip!' })).toBe('failed')
    expect(store.getState().error).toBe('Could not save: the note no longer exists')
    expect(store.getState().notes).toEqual([])
  })

  it('treats a plain Error with the 404 text as a generic failure', async () => {
    const stores = createNoteStores()
    const store = stores.get(november)
    await store.refresh()
    mockApi.updateNote.mockRejectedValue(new Error('API error: 404'))

    expect(await store.save(trip, { text: 'Trip!' })).toBe('failed')
    expect(store.getState().error).toBe('Could not save: API error: 404')
    expect(store.getState().notes).toEqual([trip])
  })

  describe('a load during a write that then fails', () => {
    const renamed = { ...trip, text: 'Trip (Muse)' }

    it('restores the copy the load saw after a failed save', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      await store.refresh()
      const save = defer<Note>()
      mockApi.updateNote.mockReturnValueOnce(save.promise)
      const saved = store.save(trip, { text: 'Trip!' })

      mockApi.getReview.mockResolvedValue({ ...november, notes: [renamed] })
      await store.refresh()
      save.reject(new ApiError(500))
      expect(await saved).toBe('failed')
      expect(store.getState().notes).toEqual([renamed])
    })

    it('restores the copy the load saw after a failed delete', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      await store.refresh()
      const deletion = defer<void>()
      mockApi.deleteNote.mockReturnValueOnce(deletion.promise)
      store.remove(trip)
      const sent = store.flush()

      mockApi.getReview.mockResolvedValue({ ...november, notes: [renamed] })
      await store.refresh()
      deletion.reject(new ApiError(500))
      await sent
      expect(store.getState().notes).toEqual([renamed])
    })

    it('restores nothing after a failed save of a note the load saw deleted', async () => {
      const stores = createNoteStores()
      const store = stores.get(november)
      await store.refresh()
      const save = defer<Note>()
      mockApi.updateNote.mockReturnValueOnce(save.promise)
      const saved = store.save(trip, { text: 'Trip!' })

      mockApi.getReview.mockResolvedValue({ ...november, notes: [] })
      await store.refresh()
      save.reject(new ApiError(500))
      await saved
      expect(store.getState().notes).toEqual([])
    })
  })

  describe('when an add answers after a refresh showed the note and it changed', () => {
    const swim: Note = { ...trip, id: 'n3', text: 'Swim', createdAt: '2026-11-03T00:00:00.000Z' }

    async function addAnsweringLate() {
      const stores = createNoteStores()
      const store = stores.get(november)
      mockApi.getReview.mockResolvedValue({ ...november, notes: [] })
      await store.refresh()
      const post = defer<Note>()
      mockApi.addNote.mockReturnValueOnce(post.promise)
      const added = store.add({ type: 'event', text: 'Swim' })
      mockApi.getReview.mockResolvedValue({ ...november, notes: [swim] })
      await store.refresh()
      expect(store.getState().notes).toEqual([swim])
      return { store, added, answer: () => post.resolve(swim) }
    }

    it('keeps the newer edit', async () => {
      const { store, added, answer } = await addAnsweringLate()
      const edited = { ...swim, text: 'Swim!' }
      mockApi.updateNote.mockResolvedValueOnce(edited)
      expect(await store.save(swim, { text: 'Swim!' })).toBe('saved')

      answer()
      await added
      expect(store.getState().notes).toEqual([edited])
    })

    it('keeps a delete', async () => {
      const { store, added, answer } = await addAnsweringLate()
      store.remove(swim)

      answer()
      await added
      expect(store.getState().notes).toEqual([])
      expect(store.getState().pendingDelete).toEqual(swim)
    })

    it('keeps a note moved away out', async () => {
      const { store, added, answer } = await addAnsweringLate()
      mockApi.updateNote.mockResolvedValueOnce(swim)
      expect(await store.save(swim, { moveTo: december })).toBe('moved')

      answer()
      await added
      expect(store.getState().notes).toEqual([])
    })
  })

  describe('when a note moves back before its first move answers', () => {
    async function moveBackBeforeFirstAnswer() {
      const stores = createNoteStores()
      const source = stores.get(november)
      const target = stores.get(december)
      mockApi.getReview.mockImplementation(async (ym) => ({
        ...ym,
        notes: ym.month === 11 ? [trip] : [],
      }))
      await Promise.all([source.refresh(), target.refresh()])
      const first = defer<Note>()
      mockApi.updateNote.mockReturnValueOnce(first.promise)
      const movedAway = source.save(trip, { moveTo: december })
      mockApi.getReview.mockResolvedValue({ ...december, notes: [trip] })
      await target.refresh()
      mockApi.updateNote.mockResolvedValueOnce(trip)
      expect(await target.save(trip, { moveTo: november })).toBe('moved')
      return { source, target, movedAway, first }
    }

    it('shows the note back in its first month', async () => {
      const { source, target } = await moveBackBeforeFirstAnswer()
      expect(source.getState().notes).toEqual([trip])
      expect(target.getState().notes).toEqual([])
    })

    it('keeps it there when the first move answers', async () => {
      const { source, target, movedAway, first } = await moveBackBeforeFirstAnswer()
      first.resolve(trip)
      await movedAway

      expect(source.getState().notes).toEqual([trip])
      expect(source.getState().savingIds.has('n1')).toBe(false)
      expect(target.getState().notes).toEqual([])
    })

    it('keeps it there when the first move fails late', async () => {
      const { source, movedAway, first } = await moveBackBeforeFirstAnswer()
      first.reject(new ApiError(500))
      await movedAway

      expect(source.getState().notes).toEqual([trip])
      expect(source.getState().error).toBeNull()
    })

    it('lets a refresh of the first month keep showing it', async () => {
      const { source, movedAway, first } = await moveBackBeforeFirstAnswer()
      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip] })
      await source.refresh()
      expect(source.getState().notes).toEqual([trip])

      first.resolve(trip)
      await movedAway
      await source.refresh()
      expect(source.getState().notes).toEqual([trip])
    })

    it('lets the note be edited there before the first move answers', async () => {
      const { source } = await moveBackBeforeFirstAnswer()
      expect(source.getState().savingIds.has('n1')).toBe(false)
    })
  })

  it('keeps a note hidden from a refresh while its delete is in flight', async () => {
    const stores = createNoteStores()
    const store = stores.get(november)
    await store.refresh()
    const deletion = defer<void>()
    mockApi.deleteNote.mockReturnValue(deletion.promise)

    store.remove(trip)
    const sent = store.flush()
    await store.refresh()
    expect(store.getState().notes).toEqual([])

    deletion.resolve()
    await sent
    mockApi.getReview.mockResolvedValue({ ...november, notes: [] })
    await store.refresh()
    expect(store.getState().notes).toEqual([])
  })

  it('sends the pending delete of every month on flushAll', async () => {
    const stores = createNoteStores()
    const nov = stores.get(november)
    const dec = stores.get(december)
    await Promise.all([nov.refresh(), dec.refresh()])
    nov.remove(trip)
    dec.remove(trip)

    await stores.flushAll()
    expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
    expect(mockApi.deleteNote).toHaveBeenCalledWith(december, 'n1')
  })
})
