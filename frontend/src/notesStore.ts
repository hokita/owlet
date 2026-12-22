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
  reserve: (id: string, onLanded: () => void) => number | null
  receive: (note: Note, version: number) => void
  release: (id: string, version: number) => void
}

export interface NoteStores {
  get: (month: YearMonth) => MonthNotesStore
  flushAll: () => Promise<void>
}

interface Write {
  version: number
  previous: number | undefined
}

function sameNote(a: Note | undefined, b: Note): boolean {
  return (
    a !== undefined &&
    a.id === b.id &&
    a.type === b.type &&
    a.text === b.text &&
    a.kind === b.kind &&
    a.source === b.source &&
    a.createdAt === b.createdAt
  )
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
  let pending: { note: Note; timer: ReturnType<typeof setTimeout> } | null = null
  const sending = new Map<string, { write: Write; restore: Note | null }>()
  const saving = new Map<string, { write: Write; restore: Note | null; moving: boolean }>()
  const incoming = new Map<string, { write: Write; observed?: Note | null; onLanded: () => void }>()
  const versions = new Map<string, number>()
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

  function put(note: Note) {
    setNotes((notes) => mergeNotes(notes, [note]))
  }

  function stamp(id: string): number {
    clock += 1
    versions.set(id, clock)
    return clock
  }

  function begin(id: string): Write {
    const previous = versions.get(id)
    return { version: stamp(id), previous }
  }

  function newest(id: string, version: number): boolean {
    return (versions.get(id) ?? 0) <= version
  }

  function retract(id: string, write: Write) {
    if (!newest(id, write.version)) return
    if (write.previous === undefined) versions.delete(id)
    else versions.set(id, write.previous)
  }

  function settled(id: string): boolean {
    return pending?.note.id !== id && !sending.has(id) && !saving.has(id) && !incoming.has(id)
  }

  function stopSaving(id: string) {
    if (!saving.delete(id)) return
    set({ savingIds: new Set(saving.keys()) })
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
    const write = begin(id)
    const entry = { write, restore: current.note as Note | null }
    sending.set(id, entry)
    return api
      .deleteNote(month, id)
      .then(
        () => {
          if (newest(id, write.version)) stamp(id)
        },
        (e: Error) => {
          if (!newest(id, write.version)) return
          if (e.message === 'API error: 404') {
            stamp(id)
            set({ error: `Could not delete: the note is no longer in ${formatMonth(month)}` })
            return
          }
          retract(id, write)
          if (entry.restore) put(entry.restore)
          set({ error: `Could not delete: ${e.message}` })
        }
      )
      .finally(() => {
        if (sending.get(id) === entry) sending.delete(id)
      })
  }

  function observe(id: string, seen: Note | null, since: number, notes: Map<string, Note>) {
    if (pending?.note.id === id) {
      if (!newest(id, since)) return
      if (seen) {
        pending.note = seen
        set({ pendingDelete: seen })
      } else {
        cancelPending()
      }
      return
    }
    const arriving = incoming.get(id)
    if (arriving) {
      if ((arriving.write.previous ?? 0) > since) return
      if (!seen) {
        arriving.observed = null
        return
      }
      incoming.delete(id)
      arriving.onLanded()
      stopSaving(id)
      stamp(id)
      notes.set(id, seen)
      return
    }
    const deleting = sending.get(id)
    if (deleting) {
      if ((deleting.write.previous ?? 0) <= since) deleting.restore = seen
      return
    }
    const saved = saving.get(id)
    if (saved) {
      if ((saved.write.previous ?? 0) > since) return
      if (seen && !saved.moving && sameNote(notes.get(id), seen)) {
        stopSaving(id)
        stamp(id)
        return
      }
      saved.restore = seen
      return
    }
    if (!newest(id, since)) return
    if (seen) notes.set(id, seen)
    else notes.delete(id)
    versions.set(id, since)
  }

  async function load(): Promise<void> {
    clock += 1
    const since = clock
    if (!state.loaded) set({ loadError: null })
    try {
      const review = await api.getReview(month)
      const seen = new Map(review.notes.map((n) => [n.id, n]))
      const notes = new Map(state.notes.map((n) => [n.id, n]))
      const ids = new Set([
        ...notes.keys(),
        ...seen.keys(),
        ...(pending ? [pending.note.id] : []),
        ...sending.keys(),
        ...saving.keys(),
        ...incoming.keys(),
      ])
      for (const id of ids) observe(id, seen.get(id) ?? null, since, notes)
      set({
        notes: mergeNotes([], [...notes.values()]),
        loaded: true,
        loadError: null,
        refreshError: null,
      })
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
    clock += 1
    const startedAt = clock
    try {
      const note = await api.addNote(month, input)
      if (newest(note.id, startedAt)) {
        stamp(note.id)
        put(note)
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
    const reservation = target ? target.reserve(id, () => landed()) : null
    if (moveTo && reservation === null) {
      set({ error: `Could not move: the note is still changing in ${formatMonth(moveTo)}` })
      return Promise.resolve('failed')
    }
    const arrival = target && reservation !== null ? { target, reservation } : null
    const write = begin(id)
    if (moveTo) without(id)
    else setNotes((notes) => replaceNote(notes, applyUpdate(previous, update)))
    const entry = { write, restore: previous as Note | null, moving: Boolean(moveTo) }
    function landed() {
      if (saving.get(id) !== entry) return
      stopSaving(id)
      stamp(id)
    }
    saving.set(id, entry)
    set({ savingIds: new Set(saving.keys()) })
    return api
      .updateNote(month, id, update)
      .then(
        (saved): SaveResult => {
          arrival?.target.receive(saved, arrival.reservation)
          if (saving.get(id) === entry && newest(id, write.version)) {
            stamp(id)
            set({ error: null })
            if (!target) setNotes((notes) => replaceNote(notes, saved))
          }
          return target ? 'moved' : 'saved'
        },
        (e: Error): SaveResult => {
          arrival?.target.release(id, arrival.reservation)
          if (saving.get(id) !== entry || !newest(id, write.version)) return 'failed'
          if (e.message === 'API error: 404') {
            stamp(id)
            without(id)
            set({ error: 'Could not save: the note no longer exists' })
            return 'failed'
          }
          retract(id, write)
          if (entry.restore) put(entry.restore)
          else without(id)
          set({ error: `Could not save: ${e.message}` })
          return 'failed'
        }
      )
      .finally(() => {
        if (saving.get(id) === entry) stopSaving(id)
      })
  }

  function remove(note: Note) {
    if (!settled(note.id)) return
    void flush()
    without(note.id)
    pending = { note, timer: setTimeout(flush, UNDO_MS) }
    set({ pendingDelete: note })
  }

  function undo() {
    const current = pending
    if (!current) return
    cancelPending()
    put(current.note)
  }

  function reserve(id: string, onLanded: () => void): number | null {
    if (!settled(id)) return null
    const write = begin(id)
    incoming.set(id, { write, onLanded })
    return write.version
  }

  function receive(note: Note, version: number) {
    if (incoming.get(note.id)?.write.version !== version) return
    incoming.delete(note.id)
    if (!newest(note.id, version)) return
    stamp(note.id)
    stopSaving(note.id)
    put(note)
  }

  function release(id: string, version: number) {
    const arriving = incoming.get(id)
    if (arriving?.write.version !== version) return
    incoming.delete(id)
    retract(id, arriving.write)
    if (arriving.observed === null) without(id)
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
    reserve,
    receive,
    release,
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
