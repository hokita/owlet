import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockAuth = vi.hoisted(() => ({
  currentUser: { getIdToken: vi.fn().mockResolvedValue('fake-token') } as {
    getIdToken: () => Promise<string>
  } | null,
}))
vi.mock('./firebase', () => ({ auth: mockAuth }))

import { api } from './api'
import { ApiError, errorMessage } from './apiError'

const mockFetch = vi.fn()
vi.stubGlobal('fetch', mockFetch)

const signedInUser = mockAuth.currentUser

beforeEach(() => {
  mockFetch.mockReset()
  mockAuth.currentUser = signedInUser
  vi.stubEnv('VITE_API_URL', 'http://api.test')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

const note = { id: 'n1', type: 'event', text: 'Trip', createdAt: '2026-11-14T00:00:00.000Z' }

describe('api.getReview', () => {
  it('sends the bearer token to /api/reviews/:year/:month', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ year: 2026, month: 11, notes: [note] }),
    })
    const result = await api.getReview({ year: 2026, month: 11 })
    expect(mockFetch).toHaveBeenCalledWith(
      'http://api.test/api/reviews/2026/11',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fake-token' }),
      })
    )
    expect(result).toEqual({ year: 2026, month: 11, notes: [note] })
  })

  it('throws on a non-OK response', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 401 })
    await expect(api.getReview({ year: 2026, month: 11 })).rejects.toThrow('API error: 401')
  })

  it('throws an ApiError carrying the status', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 503 })
    const error = await api.getReview({ year: 2026, month: 11 }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 503, message: 'API error: 503' })
  })

  it('throws without calling fetch when signed out', async () => {
    mockAuth.currentUser = null
    await expect(api.getReview({ year: 2026, month: 11 })).rejects.toThrow('Not signed in')
    expect(mockFetch).not.toHaveBeenCalled()
  })

  it('throws without calling fetch when VITE_API_URL is not set', async () => {
    vi.stubEnv('VITE_API_URL', '')
    await expect(api.getReview({ year: 2026, month: 11 })).rejects.toThrow(
      'VITE_API_URL is not set'
    )
    expect(mockFetch).not.toHaveBeenCalled()
  })
})

describe('api.addNote', () => {
  it('POSTs the note as JSON', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 201, json: async () => note })
    const result = await api.addNote({ year: 2026, month: 11 }, { type: 'event', text: 'Trip' })
    expect(mockFetch).toHaveBeenCalledWith(
      'http://api.test/api/reviews/2026/11/notes',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ type: 'event', text: 'Trip' }),
      })
    )
    expect(result).toEqual(note)
  })
})

describe('api kinds', () => {
  it('sends the kind when adding', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 201, json: async () => note })
    await api.addNote({ year: 2026, month: 11 }, { type: 'event', text: 'x', kind: 'outing' })
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toEqual({
      type: 'event',
      text: 'x',
      kind: 'outing',
    })
  })

  it('sends kind null when clearing', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => note })
    await api.updateNote({ year: 2026, month: 11 }, 'n1', { kind: null })
    expect(mockFetch.mock.calls[0][1].body).toBe('{"kind":null}')
  })
})

describe('api.deleteNote', () => {
  it('DELETEs the note without reading a body', async () => {
    const json = vi.fn()
    mockFetch.mockResolvedValue({ ok: true, status: 204, json })
    await api.deleteNote({ year: 2026, month: 11 }, 'n1')
    expect(mockFetch).toHaveBeenCalledWith(
      'http://api.test/api/reviews/2026/11/notes/n1',
      expect.objectContaining({ method: 'DELETE' })
    )
    expect(json).not.toHaveBeenCalled()
  })
})

describe('api.updateNote', () => {
  it('sends PATCH with the body to the encoded note path', async () => {
    mockFetch.mockResolvedValue({ ok: true, status: 200, json: async () => note })
    const result = await api.updateNote({ year: 2026, month: 11 }, 'n/1', {
      text: 'x',
      moveTo: { year: 2026, month: 12 },
    })
    expect(mockFetch).toHaveBeenCalledWith(
      'http://api.test/api/reviews/2026/11/notes/n%2F1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ text: 'x', moveTo: { year: 2026, month: 12 } }),
        headers: expect.objectContaining({ Authorization: 'Bearer fake-token' }),
      })
    )
    expect(result).toEqual(note)
  })

  it('throws on 404', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404 })
    await expect(api.updateNote({ year: 2026, month: 11 }, 'n1', { text: 'x' })).rejects.toThrow(
      'API error: 404'
    )
  })
})

describe('goals', () => {
  const goal = { id: 'g/1', text: 'Run', source: 'app', createdAt: '2026-12-21T00:00:00.000Z' }

  function respond(status: number, body?: unknown) {
    mockFetch.mockResolvedValue({ ok: status < 400, status, json: async () => body })
  }

  function lastCall(): [string, RequestInit] {
    return mockFetch.mock.calls[0] as [string, RequestInit]
  }

  it("getGoals reads the year's goals", async () => {
    respond(200, { year: 2027, goals: [goal] })
    expect(await api.getGoals(2027)).toEqual({ year: 2027, goals: [goal] })
    expect(lastCall()[0]).toBe('http://api.test/api/years/2027/goals')
    expect(lastCall()[1].headers).toEqual(
      expect.objectContaining({ Authorization: 'Bearer fake-token' })
    )
  })

  it('addGoal posts the text', async () => {
    respond(201, goal)
    expect(await api.addGoal(2027, 'Run')).toEqual(goal)
    expect(lastCall()[0]).toBe('http://api.test/api/years/2027/goals')
    expect(lastCall()[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ text: 'Run' }) })
  })

  it('updateGoal patches the text with the id encoded', async () => {
    respond(200, goal)
    expect(await api.updateGoal(2027, 'g/1', 'Run more')).toEqual(goal)
    expect(lastCall()[0]).toBe('http://api.test/api/years/2027/goals/g%2F1')
    expect(lastCall()[1]).toMatchObject({
      method: 'PATCH',
      body: JSON.stringify({ text: 'Run more' }),
    })
  })

  it('deleteGoal deletes with the id encoded', async () => {
    respond(204)
    await expect(api.deleteGoal(2027, 'g/1')).resolves.toBeUndefined()
    expect(lastCall()[0]).toBe('http://api.test/api/years/2027/goals/g%2F1')
    expect(lastCall()[1]).toMatchObject({ method: 'DELETE' })
  })

  it('addGoal throws the status on a full year', async () => {
    respond(409)
    await expect(api.addGoal(2027, 'Run')).rejects.toThrow('API error: 409')
  })
})

describe('errorMessage', () => {
  it("returns an Error's message", () => {
    expect(errorMessage(new ApiError(500))).toBe('API error: 500')
  })

  it('stringifies anything else', () => {
    expect(errorMessage('offline')).toBe('offline')
  })
})
