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
