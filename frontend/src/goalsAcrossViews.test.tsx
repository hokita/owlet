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

import App from './App'
import type { Goal } from './goals'

const run: Goal = { id: 'g1', text: 'Run', source: 'app', createdAt: '2026-01-01T00:00:00.000Z' }
const read: Goal = { id: 'g2', text: 'Read', source: 'app', createdAt: '2026-01-02T00:00:00.000Z' }

function goals(year: number) {
  return screen.getByRole('region', { name: `${year} goals` })
}

function goalTexts(year: number) {
  return within(goals(year))
    .queryAllByRole('button', { name: /^Edit goal/ })
    .map((b) => b.textContent)
}

async function openMonth(heading: string) {
  await screen.findByRole('heading', { name: heading })
  await screen.findByRole('region', { name: 'Events' })
}

async function openGoalsTab(year: number) {
  fireEvent.click(screen.getByRole('link', { name: `${year} goals` }))
  await screen.findByRole('region', { name: `${year} goals` })
}

async function openMonthTab(name: string, heading: string) {
  fireEvent.click(screen.getByRole('link', { name }))
  await openMonth(heading)
}

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  window.history.replaceState(null, '', '/2026/11')
  mockApi.getReview.mockImplementation(async ({ year, month }) => ({ year, month, notes: [] }))
  mockApi.getGoals.mockImplementation(async (year: number) => ({
    year,
    goals: year === 2026 ? [run, read] : [],
  }))
  mockApi.deleteGoal.mockResolvedValue(undefined)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('goals across tabs and years', () => {
  it('keeps a goal deleted on the goals tab hidden after a visit to the month', async () => {
    let finishDelete: () => void = () => {}
    mockApi.deleteGoal.mockReturnValue(new Promise<void>((r) => (finishDelete = r)))
    render(<App />)
    await openMonth('November 2026')
    await openGoalsTab(2026)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete goal "Run"' }))

    await openMonthTab('November', 'November 2026')
    await openGoalsTab(2026)
    await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(goalTexts(2026)).toEqual(['Read'])

    await act(async () => finishDelete())
    mockApi.getGoals.mockResolvedValue({ year: 2026, goals: [read] })
    expect(goalTexts(2026)).toEqual(['Read'])
  })

  it('keeps the undo for a goal deleted before a visit to the month', async () => {
    render(<App />)
    await openMonth('November 2026')
    await openGoalsTab(2026)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete goal "Run"' }))

    await openMonthTab('November', 'November 2026')
    await openGoalsTab(2026)
    fireEvent.click(within(goals(2026)).getByRole('button', { name: 'Undo' }))
    expect(goalTexts(2026)).toEqual(['Run', 'Read'])
    expect(mockApi.deleteGoal).not.toHaveBeenCalled()
  })

  it('keeps an edit still saving after a visit to the month', async () => {
    let finishSave: (goal: Goal) => void = () => {}
    mockApi.updateGoal.mockReturnValue(new Promise((r) => (finishSave = r)))
    render(<App />)
    await openMonth('November 2026')
    await openGoalsTab(2026)
    fireEvent.click(await screen.findByRole('button', { name: 'Edit goal "Run"' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Goal text' }), {
      target: { value: 'Run more' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await openMonthTab('November', 'November 2026')
    await openGoalsTab(2026)
    await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(2))
    await act(async () => {})
    expect(goalTexts(2026)).toEqual(['Run more', 'Read'])
    expect(within(goals(2026)).getByRole('button', { name: 'Edit goal "Run more"' })).toBeDisabled()

    await act(async () => finishSave({ ...run, text: 'Run more' }))
    expect(goalTexts(2026)).toEqual(['Run more', 'Read'])
  })

  it('still sends a pending delete of the old year after moving to the next year', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    window.history.replaceState(null, '', '/2026/12')
    render(<App />)
    await openMonth('December 2026')
    await openGoalsTab(2026)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete goal "Run"' }))

    fireEvent.click(screen.getByRole('button', { name: 'Plan 2027 goals' }))
    await screen.findByRole('region', { name: '2027 goals' })
    await act(async () => vi.advanceTimersByTime(5000))
    expect(mockApi.deleteGoal).toHaveBeenCalledWith(2026, 'g1')
    expect(mockApi.deleteGoal).toHaveBeenCalledTimes(1)
  })

  it('sends pending deletes of every year before signing out', async () => {
    let finishDelete: () => void = () => {}
    mockApi.deleteGoal.mockReturnValue(new Promise<void>((r) => (finishDelete = r)))
    window.history.replaceState(null, '', '/2026/12')
    render(<App />)
    await openMonth('December 2026')
    await openGoalsTab(2026)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete goal "Run"' }))

    fireEvent.click(screen.getByRole('button', { name: 'Plan 2027 goals' }))
    await screen.findByRole('region', { name: '2027 goals' })
    await openMonthTab('December 2026', 'December 2026')
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    await waitFor(() => expect(mockApi.deleteGoal).toHaveBeenCalledWith(2026, 'g1'))
    expect(mockSignOut).not.toHaveBeenCalled()
    await act(async () => finishDelete())
    expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' })
  })
})
