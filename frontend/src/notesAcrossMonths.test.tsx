import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi, mockSignOut } = vi.hoisted(() => ({
  mockApi: {
    getReview: vi.fn(),
    addNote: vi.fn(),
    deleteNote: vi.fn(),
    updateNote: vi.fn(),
    getGoals: vi.fn(),
    addGoal: vi.fn(),
    updateGoal: vi.fn(),
    deleteGoal: vi.fn(),
  },
  mockSignOut: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, callback: (user: object) => void) => {
    callback({ uid: 'u1' })
    return () => {}
  },
  signOut: mockSignOut,
}))
vi.mock('./firebase', () => ({ auth: { name: 'auth' } }))
vi.mock('./api', () => ({ api: mockApi }))
vi.mock('./useKeyboardInset', () => ({ useKeyboardInset: () => 0 }))

import { ApiError } from './apiError'
import App from './App'
import type { Note } from './notes'
import type { YearMonth } from './month'

const november = { year: 2026, month: 11 }
const december = { year: 2026, month: 12 }
const trip: Note = {
  id: 'n1',
  type: 'event',
  text: 'Trip',
  source: 'app',
  createdAt: '2026-11-01T00:00:00.000Z',
}
const run: Note = {
  id: 'n2',
  type: 'event',
  text: 'Run',
  source: 'app',
  createdAt: '2026-11-02T00:00:00.000Z',
}

let server: Record<string, Note[]>

const key = ({ year, month }: YearMonth) => `${year}-${month}`

function eventTexts() {
  return within(screen.getByRole('region', { name: 'Events' }))
    .queryAllByRole('button', { name: /^Edit "/ })
    .map((b) => b.textContent)
}

async function openMonth(heading: string) {
  await screen.findByRole('heading', { name: heading })
  await screen.findByRole('region', { name: 'Events' })
  await act(async () => {})
}

async function next(heading: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
  await openMonth(heading)
}

async function previous(heading: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
  await openMonth(heading)
}

function defer<T>() {
  let resolve: (value: T) => Promise<void> = async () => {}
  let reject: (error: Error) => Promise<void> = async () => {}
  const promise = new Promise<T>((res, rej) => {
    resolve = (value) => act(async () => res(value))
    reject = (error) => act(async () => rej(error))
  })
  return { promise, resolve: (v: T) => resolve(v), reject: (e: Error) => reject(e) }
}

function moveTripToDecember() {
  fireEvent.click(screen.getByRole('button', { name: 'Edit "Trip"' }))
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-12' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  window.history.replaceState(null, '', '/2026/11')
  server = { [key(november)]: [trip, run], [key(december)]: [] }
  mockApi.getReview.mockImplementation(async (ym: YearMonth) => ({
    ...ym,
    notes: server[key(ym)] ?? [],
  }))
  mockApi.getGoals.mockImplementation(async (year: number) => ({ year, goals: [] }))
  mockApi.deleteNote.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('notes across months', () => {
  it('keeps a deleted note hidden when you come back before its delete finishes', async () => {
    const deletion = defer<void>()
    mockApi.deleteNote.mockReturnValue(deletion.promise)
    render(<App />)
    await openMonth('November 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))

    await next('December 2026')
    expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
    await previous('November 2026')
    expect(eventTexts()).toEqual(['Run'])

    server[key(november)] = [run]
    await deletion.resolve()
    expect(eventTexts()).toEqual(['Run'])
  })

  it('shows a moved note in its new month when you get there before the move finishes', async () => {
    const save = defer<Note>()
    mockApi.updateNote.mockReturnValue(save.promise)
    render(<App />)
    await openMonth('November 2026')
    moveTripToDecember()

    await next('December 2026')
    expect(eventTexts()).toEqual([])

    server = { [key(november)]: [run], [key(december)]: [trip] }
    await save.resolve(trip)
    expect(eventTexts()).toEqual(['Trip'])
  })

  it('keeps a moved note out of its old month when you come back before the move finishes', async () => {
    const save = defer<Note>()
    mockApi.updateNote.mockReturnValue(save.promise)
    render(<App />)
    await openMonth('November 2026')
    moveTripToDecember()

    await next('December 2026')
    await previous('November 2026')
    expect(eventTexts()).toEqual(['Run'])

    server = { [key(november)]: [run], [key(december)]: [trip] }
    await save.resolve(trip)
    expect(eventTexts()).toEqual(['Run'])
  })

  it('deletes a moved note from the month it moved to', async () => {
    mockApi.updateNote.mockResolvedValue(trip)
    render(<App />)
    await openMonth('November 2026')
    moveTripToDecember()
    await waitFor(() => expect(mockApi.updateNote).toHaveBeenCalled())

    server = { [key(november)]: [run], [key(december)]: [trip] }
    await next('December 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
    await previous('November 2026')

    expect(mockApi.deleteNote).toHaveBeenCalledTimes(1)
    expect(mockApi.deleteNote).toHaveBeenCalledWith(december, 'n1')
    expect(eventTexts()).toEqual(['Run'])
  })

  it('puts a failed move back in its old month after you have left it', async () => {
    const save = defer<Note>()
    mockApi.updateNote.mockReturnValue(save.promise)
    render(<App />)
    await openMonth('November 2026')
    moveTripToDecember()

    await next('December 2026')
    await save.reject(new ApiError(500))
    await previous('November 2026')
    expect(eventTexts()).toEqual(['Trip', 'Run'])
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save: API error: 500')
  })

  it('shows a note added just before leaving when you come back', async () => {
    const post = defer<Note>()
    mockApi.addNote.mockReturnValue(post.promise)
    const swim: Note = { ...trip, id: 'n3', text: 'Swim', createdAt: '2026-11-03T00:00:00.000Z' }
    render(<App />)
    await openMonth('November 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Add event' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), {
      target: { value: 'Swim' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }))

    await next('December 2026')
    await previous('November 2026')
    expect(eventTexts()).toEqual(['Trip', 'Run'])

    server[key(november)] = [trip, run, swim]
    await post.resolve(swim)
    expect(eventTexts()).toEqual(['Trip', 'Run', 'Swim'])
  })

  it('keeps the error of a delete that failed after you left the month', async () => {
    const deletion = defer<void>()
    mockApi.deleteNote.mockReturnValue(deletion.promise)
    render(<App />)
    await openMonth('November 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))

    await next('December 2026')
    await deletion.reject(new ApiError(500))
    await previous('November 2026')
    expect(eventTexts()).toEqual(['Trip', 'Run'])
    expect(screen.getByRole('alert')).toHaveTextContent('Could not delete: API error: 500')
  })

  it('sends pending note deletes before signing out', async () => {
    const deletion = defer<void>()
    mockApi.deleteNote.mockReturnValue(deletion.promise)
    render(<App />)
    await openMonth('November 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1'))
    expect(mockSignOut).not.toHaveBeenCalled()
    await deletion.resolve()
    expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' })
  })
})
