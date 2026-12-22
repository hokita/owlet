import { api } from './api'
import type { NoteUpdate } from './api'
import { formatMonth } from './month'
import type { YearMonth } from './month'
import { applyUpdate, mergeNotes, replaceNote } from './notes'
import type { Note, NoteKind, NoteType } from './notes'

const UNDO_MS = 5000

const REFRESH_FAILED = "Couldn't refresh. Pull to try again."

export interface MonthNotesState {
  notes: Note[]
  loaded: boolean
  loadError: string | null
  refreshError: string | null
  error: string | null
  pendingDelete: Note | null
  savingIds: ReadonlySet<string>
}

export type SaveResult = 'saved' | 'moved' | 'failed'

export interface MonthNotesStore {
  getState: () => MonthNotesState
  subscribe: (listener: () => void) => () => void
  refresh: () => Promise<void>
  add: (input: { type: NoteType; text: string; kind?: NoteKind }) => Promise<void>
  save: (note: Note, update: NoteUpdate) => Promise<SaveResult>
  remove: (note: Note) => void
  undo: () => void
  flush: () => Promise<void>
  reserve: (id: string) => number
  receive: (note: Note, version: number) => void
}

export interface NoteStores {
  get: (month: YearMonth) => MonthNotesStore
  flushAll: () => Promise<void>
}

function createMonthNotesStore(
  month: YearMonth,
  storeFor: (month: YearMonth) => MonthNotesStore
): MonthNotesStore {
  let state: MonthNotesState = {
    notes: [],
    loaded: false,
    loadError: null,
    refreshError: null,
    error: null,
    pendingDelete: null,
    savingIds: new Set(),
  }
  const listeners = new Set<() => void>()
  let pending: { note: Note; version: number; timer: ReturnType<typeof setTimeout> } | null = null
  const sendingDeletes = new Set<string>()
  const saving = new Map<string, number>()
  const changedAt = new Map<string, number>()
  let clock = 0
  let refreshing: Promise<void> | null = null

  function set(patch: Partial<MonthNotesState>) {
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  function setNotes(update: (notes: Note[]) => Note[]) {
    set({ notes: update(state.notes) })
  }

  function without(id: string) {
    setNotes((notes) => notes.filter((n) => n.id !== id))
  }

  function startSaving(id: string, version: number) {
    saving.set(id, version)
    set({ savingIds: new Set(saving.keys()) })
  }

  function stopSaving(id: string) {
    saving.delete(id)
    set({ savingIds: new Set(saving.keys()) })
  }

  function touch(id: string): number {
    clock += 1
    changedAt.set(id, clock)
    return clock
  }

  function newest(id: string, version: number): boolean {
    return (changedAt.get(id) ?? 0) <= version
  }

  function settled(id: string): boolean {
    return pending?.note.id !== id && !sendingDeletes.has(id) && !state.savingIds.has(id)
  }

  function writable(id: string, since: number): boolean {
    return settled(id) && newest(id, since)
  }

  function cancelPending() {
    if (!pending) return
    clearTimeout(pending.timer)
    pending = null
    set({ pendingDelete: null })
  }

  function flush(): Promise<void> {
    const current = pending
    if (!current) return Promise.resolve()
    cancelPending()
    const id = current.note.id
    const version = current.version
    sendingDeletes.add(id)
    return api
      .deleteNote(month, id)
      .then(
        () => {
          if (newest(id, version)) touch(id)
        },
        (e: Error) => {
          if (!newest(id, version)) return
          touch(id)
          if (e.message === 'API error: 404') {
            set({ error: `Could not delete: the note is no longer in ${formatMonth(month)}` })
            return
          }
          setNotes((notes) => mergeNotes(notes, [current.note]))
          set({ error: `Could not delete: ${e.message}` })
        }
      )
      .finally(() => sendingDeletes.delete(id))
  }

  async function load(): Promise<void> {
    const since = clock
    if (!state.loaded) set({ loadError: null })
    try {
      const review = await api.getReview(month)
      const incoming = review.notes.filter((n) => writable(n.id, since))
      const kept = state.loaded ? state.notes.filter((n) => !writable(n.id, since)) : state.notes
      set({ notes: mergeNotes(kept, incoming), loaded: true, loadError: null, refreshError: null })
    } catch (e) {
      if (state.loaded) set({ refreshError: REFRESH_FAILED })
      else set({ loadError: `Could not load: ${(e as Error).message}` })
    }
  }

  function refresh(): Promise<void> {
    if (!refreshing) refreshing = load().finally(() => (refreshing = null))
    return refreshing
  }

  async function add(input: { type: NoteType; text: string; kind?: NoteKind }): Promise<void> {
    const startedAt = clock
    try {
      const note = await api.addNote(month, input)
      if (newest(note.id, startedAt)) {
        touch(note.id)
        setNotes((notes) => mergeNotes(notes, [note]))
      }
      set({ error: null })
    } catch (e) {
      set({ error: `Could not add: ${(e as Error).message}` })
      throw e
    }
  }

  function save(note: Note, update: NoteUpdate): Promise<SaveResult> {
    const id = note.id
    if (!settled(id)) return Promise.resolve('failed')
    const previous = state.notes.find((n) => n.id === id) ?? note
    const moveTo = update.moveTo
    const target = moveTo && storeFor(moveTo)
    const reservation = target ? target.reserve(id) : 0
    const version = touch(id)
    if (moveTo) without(id)
    else setNotes((notes) => replaceNote(notes, applyUpdate(previous, update)))
    startSaving(id, version)
    return api
      .updateNote(month, id, update)
      .then(
        (saved): SaveResult => {
          target?.receive(saved, reservation)
          if (newest(id, version)) {
            touch(id)
            set({ error: null })
            if (!target) setNotes((notes) => replaceNote(notes, saved))
          }
          return target ? 'moved' : 'saved'
        },
        (e: Error): SaveResult => {
          if (!newest(id, version)) return 'failed'
          touch(id)
          if (e.message === 'API error: 404') {
            without(id)
            set({ error: 'Could not save: the note no longer exists' })
            return 'failed'
          }
          setNotes((notes) =>
            moveTo ? mergeNotes(notes, [previous]) : replaceNote(notes, previous)
          )
          set({ error: `Could not save: ${e.message}` })
          return 'failed'
        }
      )
      .finally(() => {
        if (saving.get(id) === version) stopSaving(id)
      })
  }

  function remove(note: Note) {
    if (!settled(note.id)) return
    void flush()
    const version = touch(note.id)
    without(note.id)
    pending = { note, version, timer: setTimeout(flush, UNDO_MS) }
    set({ pendingDelete: note })
  }

  function undo() {
    const current = pending
    if (!current) return
    cancelPending()
    touch(current.note.id)
    setNotes((notes) => mergeNotes(notes, [current.note]))
  }

  function receive(note: Note, version: number) {
    if (!newest(note.id, version)) return
    touch(note.id)
    if (saving.has(note.id)) stopSaving(note.id)
    setNotes((notes) => mergeNotes(notes, [note]))
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    refresh,
    add,
    save,
    remove,
    undo,
    flush,
    reserve: touch,
    receive,
  }
}

export function createNoteStores(): NoteStores {
  const stores = new Map<string, MonthNotesStore>()
  function get({ year, month }: YearMonth): MonthNotesStore {
    const key = `${year}-${month}`
    let store = stores.get(key)
    if (!store) {
      store = createMonthNotesStore({ year, month }, get)
      stores.set(key, store)
    }
    return store
  }
  return {
    get,
    async flushAll() {
      await Promise.all([...stores.values()].map((store) => store.flush()))
    },
  }
}
