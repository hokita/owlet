import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
import type { NoteStores } from './notesStore'
import type { NoteUpdate } from './api'
import type { YearMonth } from './month'
import type { Note } from './notes'

const CASES = 300
const STEPS = 40
const SEED = 20261222

const MONTHS: YearMonth[] = [
  { year: 2026, month: 11 },
  { year: 2026, month: 12 },
  { year: 2027, month: 1 },
]

type Key = string
const keyOf = ({ year, month }: YearMonth): Key => `${year}-${month}`

function mulberry32(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Effect {
  key: Key
  id: string
  note: Note | null
}

interface Request {
  kind: 'get' | 'add' | 'update' | 'delete'
  ym: YearMonth
  id?: string
  text?: string
  update?: NoteUpdate
  startedAt: number
  committedAt?: number
  deliveredAt?: number
  outcome?: { ok: true; value: unknown } | { ok: false; error: Error }
  effects: Effect[]
  snapshot?: Note[]
  touches: Effect[]
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

interface Mismatch {
  key: Key
  id: string
  store: Note | undefined
  server: Note | undefined
}

async function drainMicrotasks() {
  for (let i = 0; i < 30; i++) await Promise.resolve()
}

function sortNotes(notes: Iterable<Note>): Note[] {
  return [...notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function sameNote(a: Note | undefined, b: Note | undefined): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

class Simulation {
  readonly rng: () => number
  step = 0
  seq = 0
  readonly server = new Map<Key, Map<string, Note>>()
  readonly requests: Request[] = []
  readonly lastRemote = new Map<string, number>()
  readonly lastResponse = new Map<string, Request>()
  readonly log: string[] = []
  readonly stores: NoteStores

  constructor(seed: number) {
    this.rng = mulberry32(seed)
    for (const ym of MONTHS) this.server.set(keyOf(ym), new Map())
    for (const ym of MONTHS) {
      const count = this.int(3)
      for (let i = 0; i < count; i++) this.createNote(keyOf(ym), `seed ${this.seq}`)
    }
    this.installApi()
    this.stores = createNoteStores()
  }

  int(n: number): number {
    return Math.floor(this.rng() * n)
  }

  pick<T>(items: readonly T[]): T | undefined {
    return items.length === 0 ? undefined : items[this.int(items.length)]
  }

  createNote(key: Key, text: string): Note {
    this.seq += 1
    const note: Note = {
      id: `n${this.seq}`,
      type: 'event',
      text,
      source: 'app',
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, this.seq)).toISOString(),
    }
    this.server.get(key)?.set(note.id, note)
    return note
  }

  pair(key: Key, id: string): string {
    return `${key}/${id}`
  }

  request(partial: Omit<Request, 'startedAt' | 'effects' | 'touches' | 'resolve' | 'reject'>) {
    return new Promise((resolve, reject) => {
      this.requests.push({
        ...partial,
        startedAt: this.step,
        effects: [],
        touches: [],
        resolve,
        reject,
      })
      this.log.push(`${this.step} send ${partial.kind} ${keyOf(partial.ym)} ${partial.id ?? ''}`)
    })
  }

  installApi() {
    mockApi.getReview.mockImplementation((ym: YearMonth) => this.request({ kind: 'get', ym }))
    mockApi.addNote.mockImplementation((ym: YearMonth, input: { text: string }) =>
      this.request({ kind: 'add', ym, text: input.text })
    )
    mockApi.updateNote.mockImplementation((ym: YearMonth, id: string, update: NoteUpdate) =>
      this.request({ kind: 'update', ym, id, update })
    )
    mockApi.deleteNote.mockImplementation((ym: YearMonth, id: string) =>
      this.request({ kind: 'delete', ym, id })
    )
  }

  fail(req: Request, status: number) {
    req.outcome = { ok: false, error: new ApiError(status) }
  }

  commit(req: Request) {
    req.committedAt = this.step
    const key = keyOf(req.ym)
    const month = this.server.get(key) as Map<string, Note>
    if (req.kind === 'get') {
      req.snapshot = sortNotes(month.values())
      req.outcome = { ok: true, value: { ...req.ym, notes: req.snapshot } }
      return
    }
    if (this.rng() < 0.1) {
      this.fail(req, 500)
      req.touches = req.id ? [{ key, id: req.id, note: null }] : []
      if (req.update?.moveTo)
        req.touches.push({ key: keyOf(req.update.moveTo), id: req.id as string, note: null })
      return
    }
    if (req.kind === 'add') {
      const note = this.createNote(key, req.text as string)
      req.outcome = { ok: true, value: note }
      req.effects = [{ key, id: note.id, note }]
      req.touches = req.effects
      return
    }
    const id = req.id as string
    const current = month.get(id)
    const moveTo = req.update?.moveTo
    req.touches = [{ key, id, note: null }]
    if (moveTo) req.touches.push({ key: keyOf(moveTo), id, note: null })
    if (!current) {
      this.fail(req, 404)
      return
    }
    if (req.kind === 'delete') {
      month.delete(id)
      req.outcome = { ok: true, value: undefined }
      req.effects = [{ key, id, note: null }]
      return
    }
    const updated: Note = { ...current, text: req.update?.text ?? current.text }
    if (moveTo) {
      month.delete(id)
      this.server.get(keyOf(moveTo))?.set(id, updated)
      req.effects = [
        { key, id, note: null },
        { key: keyOf(moveTo), id, note: updated },
      ]
    } else {
      month.set(id, updated)
      req.effects = [{ key, id, note: updated }]
    }
    req.outcome = { ok: true, value: updated }
  }

  async deliver(req: Request) {
    req.deliveredAt = this.step
    const outcome = req.outcome as NonNullable<Request['outcome']>
    if (req.kind !== 'get') {
      for (const t of req.touches) this.lastResponse.set(this.pair(t.key, t.id), req)
    }
    this.log.push(
      `${this.step} deliver ${req.kind} ${keyOf(req.ym)} ${req.id ?? ''} ${outcome.ok ? 'ok' : outcome.error.message}`
    )
    if (outcome.ok) req.resolve(outcome.value)
    else req.reject(outcome.error)
    await drainMicrotasks()
  }

  remote() {
    const withNotes = MONTHS.filter((ym) => (this.server.get(keyOf(ym))?.size ?? 0) > 0)
    const ym = this.pick(withNotes)
    if (!ym) return
    const key = keyOf(ym)
    const month = this.server.get(key) as Map<string, Note>
    const note = this.pick([...month.values()]) as Note
    const roll = this.rng()
    this.lastRemote.set(this.pair(key, note.id), this.step)
    if (roll < 0.4) {
      month.delete(note.id)
      this.log.push(`${this.step} remote delete ${key} ${note.id}`)
    } else if (roll < 0.7) {
      month.set(note.id, { ...note, text: `remote ${this.step}` })
      this.log.push(`${this.step} remote edit ${key} ${note.id}`)
    } else {
      const target = this.pick(MONTHS.filter((m) => keyOf(m) !== key)) as YearMonth
      const targetMonth = this.server.get(keyOf(target)) as Map<string, Note>
      if (targetMonth.has(note.id)) return
      month.delete(note.id)
      targetMonth.set(note.id, note)
      this.lastRemote.set(this.pair(keyOf(target), note.id), this.step)
      this.log.push(`${this.step} remote move ${key} ${note.id} -> ${keyOf(target)}`)
    }
  }

  async client() {
    const ym = this.pick(MONTHS) as YearMonth
    const store = this.stores.get(ym)
    const note = this.pick(store.getState().notes)
    const roll = this.rng()
    const key = keyOf(ym)
    if (roll < 0.25) {
      this.log.push(`${this.step} refresh ${key}`)
      void store.refresh()
    } else if (roll < 0.4) {
      this.log.push(`${this.step} add ${key}`)
      store.add({ type: 'event', text: `add ${this.step}` }).catch(() => {})
    } else if (roll < 0.55 && note) {
      this.log.push(`${this.step} edit ${key} ${note.id}`)
      void store.save(note, { text: `edit ${this.step}` })
    } else if (roll < 0.7 && note) {
      const target = this.pick(MONTHS.filter((m) => keyOf(m) !== key)) as YearMonth
      this.log.push(`${this.step} move ${key} ${note.id} -> ${keyOf(target)}`)
      void store.save(note, { moveTo: target })
    } else if (roll < 0.85 && note) {
      this.log.push(`${this.step} delete ${key} ${note.id}`)
      store.remove(note)
      if (this.rng() < 0.5) void store.flush()
    } else if (roll < 0.9) {
      this.log.push(`${this.step} undo ${key}`)
      store.undo()
    } else {
      this.log.push(`${this.step} flush ${key}`)
      void store.flush()
    }
    await drainMicrotasks()
  }

  async tick() {
    this.step += 1
    const uncommitted = this.requests.filter((r) => r.committedAt === undefined)
    const undelivered = this.requests.filter(
      (r) => r.committedAt !== undefined && r.deliveredAt === undefined
    )
    const roll = this.rng()
    if (roll < 0.25 && uncommitted.length > 0) this.commit(this.pick(uncommitted) as Request)
    else if (roll < 0.5 && undelivered.length > 0)
      await this.deliver(this.pick(undelivered) as Request)
    else if (roll < 0.6) this.remote()
    else await this.client()
  }

  async settle() {
    void this.stores.flushAll()
    await drainMicrotasks()
    for (;;) {
      const open = this.requests.filter((r) => r.deliveredAt === undefined)
      if (open.length === 0) return
      this.step += 1
      const req = this.pick(open) as Request
      if (req.committedAt === undefined) this.commit(req)
      else await this.deliver(req)
    }
  }

  serverNotes(ym: YearMonth): Note[] {
    return sortNotes(this.server.get(keyOf(ym))?.values() ?? [])
  }

  mismatches(): Mismatch[] {
    const found: Mismatch[] = []
    for (const ym of MONTHS) {
      const state = this.stores.get(ym).getState()
      if (!state.loaded) continue
      const key = keyOf(ym)
      const local = new Map(state.notes.map((n) => [n.id, n]))
      const remote = this.server.get(key) as Map<string, Note>
      for (const id of new Set([...local.keys(), ...remote.keys()])) {
        if (!sameNote(local.get(id), remote.get(id))) {
          found.push({ key, id, store: local.get(id), server: remote.get(id) })
        }
      }
    }
    return found
  }

  loadsOf(key: Key): Request[] {
    return this.requests.filter((r) => r.kind === 'get' && keyOf(r.ym) === key)
  }

  classify(m: Mismatch): 'unobserved' | 'window' | 'bug' {
    const pair = this.pair(m.key, m.id)
    const remoteAt = this.lastRemote.get(pair)
    if (remoteAt === undefined) return 'bug'
    const response = this.lastResponse.get(pair)
    const loads = this.loadsOf(m.key)
    const freshest = Math.max(remoteAt, response?.deliveredAt ?? 0)
    if (loads.some((l) => l.startedAt > freshest)) return 'bug'
    if (!loads.some((l) => l.startedAt > remoteAt)) return 'unobserved'
    if (!response?.outcome?.ok) return 'bug'
    const effect = response.effects.find((e) => e.key === m.key && e.id === m.id)
    if (!effect?.note) return 'bug'
    const committedAt = response.committedAt as number
    const sawEffect = loads.some(
      (l) =>
        (l.committedAt as number) > committedAt &&
        (l.committedAt as number) < remoteAt &&
        l.snapshot?.some((n) => sameNote(n, effect.note ?? undefined))
    )
    return sawEffect ? 'bug' : 'window'
  }

  async finalLoad() {
    for (const ym of MONTHS) void this.stores.get(ym).refresh()
    await drainMicrotasks()
    await this.settle()
  }
}

describe('note stores against a model server', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it(`match the server in ${CASES} seeded random interleavings`, async () => {
    const counts = { window: 0, unobserved: 0 }
    const bugs: string[] = []
    for (let c = 0; c < CASES; c++) {
      const seed = SEED + c
      const sim = new Simulation(seed)
      for (const ym of MONTHS) void sim.stores.get(ym).refresh()
      for (let s = 0; s < STEPS; s++) await sim.tick()
      await sim.settle()

      for (const m of sim.mismatches()) {
        const kind = sim.classify(m)
        if (kind === 'bug') {
          bugs.push(`seed ${seed} strong ${JSON.stringify(m)}\n${sim.log.join('\n')}`)
        } else counts[kind] += 1
      }

      await sim.finalLoad()
      for (const ym of MONTHS) {
        const state = sim.stores.get(ym).getState()
        const exact = {
          notes: state.notes,
          savingIds: [...state.savingIds],
          pendingDelete: state.pendingDelete,
        }
        const expected = { notes: sim.serverNotes(ym), savingIds: [], pendingDelete: null }
        if (JSON.stringify(exact) !== JSON.stringify(expected)) {
          bugs.push(
            `seed ${seed} exact ${keyOf(ym)} ${JSON.stringify(exact)} != ${JSON.stringify(expected)}\n${sim.log.join('\n')}`
          )
        }
      }
      if (bugs.length > 0) break
    }
    expect(bugs[0] ?? '').toBe('')
    expect(counts.window).toBeGreaterThan(0)
  }, 60_000)
})
