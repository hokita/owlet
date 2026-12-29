import { screen, fireEvent, act, within, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'

const { mockSignOut, mockApi } = vi.hoisted(() => ({
  mockSignOut: vi.fn().mockResolvedValue(undefined),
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
}))

vi.mock('firebase/auth', () => ({ signOut: mockSignOut }))
vi.mock('../firebase', () => ({ auth: { name: 'auth' } }))
vi.mock('../api', () => ({ api: mockApi }))

const { mockKeyboardInset } = vi.hoisted(() => ({ mockKeyboardInset: vi.fn(() => 0) }))
vi.mock('../useKeyboardInset', () => ({ useKeyboardInset: mockKeyboardInset }))

import { ApiError } from '../apiError'
import MonthPage from './MonthPage'
import {
  ADD_LABELS,
  at,
  startPull,
  addNote,
  firestore,
  monthPageHelpers,
  muse,
  november,
  pull,
  render,
  run,
  section,
  sectionCount,
  trip,
} from '../testing/monthPage'

const { renderLoaded, deferReview } = monthPageHelpers(mockApi.getReview)

describe('MonthPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localStorage.clear()
    mockApi.deleteNote.mockResolvedValue(undefined)
    mockApi.getGoals.mockImplementation(async (year: number) => ({ year, goals: [] }))
    mockKeyboardInset.mockReturnValue(0)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the month and its notes grouped by type', async () => {
    await renderLoaded()
    expect(mockApi.getReview).toHaveBeenCalledWith(november)
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeInTheDocument()
    const events = within(section('Events')).getAllByRole('listitem')
    expect(events.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Trip'),
      expect.stringContaining('Run'),
      'Add event',
    ])
    expect(within(section('Learned')).getByText('Firestore')).toBeInTheDocument()
    const next = within(section('Next steps')).getAllByRole('listitem')
    expect(next).toHaveLength(1)
    expect(within(next[0]).getByRole('button', { name: 'Add next step' })).toBeInTheDocument()
    expect(screen.queryByText('Nothing yet. Add one below.')).not.toBeInTheDocument()
  })

  it('ends each section with its own add row', async () => {
    await renderLoaded()
    for (const [name, label] of Object.entries(ADD_LABELS)) {
      const items = within(section(name)).getAllByRole('listitem')
      const button = within(items[items.length - 1]).getByRole('button', { name: label })
      expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }
    expect(screen.queryByRole('textbox', { name: 'New note' })).toBeNull()
  })

  it('offers no add row while the month loads', () => {
    deferReview()
    render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
    expect(screen.queryByRole('button', { name: /^Add / })).toBeNull()
  })

  it('shows one placeholder for the notes while the month loads', async () => {
    deferReview()
    render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
    expect(screen.getByRole('status', { name: 'Loading notes' })).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('says in plain words which month failed to load', async () => {
    mockApi.getReview.mockRejectedValue(new ApiError(401))
    render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load notes for November 2026.")
    expect(alert).not.toHaveTextContent('API error')
    expect(screen.queryByRole('status', { name: 'Loading notes' })).not.toBeInTheDocument()
  })

  it('offers no add row after a failed load, and shows them once Retry loads the month', async () => {
    mockApi.getReview.mockRejectedValueOnce(new ApiError(500))
    render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
    await screen.findByRole('button', { name: 'Retry' })
    expect(screen.queryByRole('button', { name: /^Add / })).toBeNull()

    mockApi.getReview.mockResolvedValueOnce({ ...november, notes: [trip] })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(
      await within(await screen.findByRole('region', { name: 'Events' })).findByRole('button', {
        name: 'Add event',
      })
    ).toBeInTheDocument()
  })

  it('draws the month arrows as icons, not text glyphs', async () => {
    await renderLoaded([])
    for (const name of ['Previous month', 'Next month']) {
      const button = screen.getByRole('button', { name })
      expect(button.textContent).toBe('')
      expect(button.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    }
  })

  it('goes to the previous and next month', async () => {
    const onNavigate = vi.fn()
    await renderLoaded([], onNavigate)
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(onNavigate).toHaveBeenCalledWith({ year: 2026, month: 10 })
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(onNavigate).toHaveBeenCalledWith({ year: 2026, month: 12 })
  })

  describe('sources and counts', () => {
    const fromAgent = (note: typeof trip) => ({ ...note, source: 'api' })
    const badges = () => screen.queryAllByRole('img', { name: 'Added by an agent' })

    it('says once that every note came from the agent, with no badge on the rows', async () => {
      await renderLoaded([fromAgent(trip), fromAgent(firestore), fromAgent(run)])
      expect(screen.getByText('3 notes this month, all added by your agent')).toBeInTheDocument()
      expect(badges()).toEqual([])
    })

    it('with mixed sources, counts the agent notes and badges their rows', async () => {
      await renderLoaded([fromAgent(trip), firestore, run])
      expect(screen.getByText('3 notes this month, 1 added by your agent')).toBeInTheDocument()
      expect(badges()).toHaveLength(1)
      expect(within(badges()[0].closest('li')!).getByText('Trip')).toBeInTheDocument()
    })

    it('says only the count when no note came from the agent', async () => {
      await renderLoaded()
      expect(screen.getByText('3 notes this month')).toBeInTheDocument()
      expect(badges()).toEqual([])
    })

    it('says nothing about sources for an empty month or while loading', async () => {
      deferReview()
      const { unmount } = render(
        <MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />
      )
      expect(screen.queryByText(/this month/)).toBeNull()
      unmount()
      await renderLoaded([])
      expect(screen.queryByText(/this month/)).toBeNull()
    })

    it('counts the notes after each heading, and none for an empty section', async () => {
      await renderLoaded()
      expect(sectionCount('Events')).toBe('2')
      expect(sectionCount('Learned')).toBe('1')
      expect(sectionCount('Next steps')).toBeNull()
    })
  })

  describe('deleting', () => {
    it('removes the row, offers Undo, and deletes after 5 seconds', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))

      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Deleted')
      expect(mockApi.deleteNote).not.toHaveBeenCalled()

      await act(async () => vi.advanceTimersByTime(5000))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('lifts the Undo toast above the on-screen keyboard', async () => {
      mockKeyboardInset.mockReturnValue(300)
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      expect(screen.getByRole('status').style.bottom).toBe('300px')
    })

    it('Undo puts the row back in place and never deletes', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

      const events = within(section('Events')).getAllByRole('listitem')
      expect(events[0]).toHaveTextContent('Trip')
      await act(async () => vi.advanceTimersByTime(10000))
      expect(mockApi.deleteNote).not.toHaveBeenCalled()
    })

    it('a second delete sends the first one right away', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
      expect(mockApi.deleteNote).not.toHaveBeenCalledWith(november, 'n3')
    })

    it('leaving the month sends the pending delete', async () => {
      const { unmount } = await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      unmount()
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
    })

    it('keeps the row gone and says so when the note is no longer in the month', async () => {
      await renderLoaded()
      mockApi.deleteNote.mockRejectedValue(new ApiError(404))
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      await act(async () => vi.advanceTimersByTime(5000))

      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not delete: the note is no longer in November 2026'
      )
    })

    it('restores the row and shows an error when the delete fails', async () => {
      await renderLoaded()
      mockApi.deleteNote.mockRejectedValue(new ApiError(500))
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      await act(async () => vi.advanceTimersByTime(5000))

      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Could not delete: API error: 500')
    })
  })

  it('sends a pending delete before signing out', async () => {
    await renderLoaded()
    let finishDelete: () => void = () => {}
    mockApi.deleteNote.mockReturnValue(new Promise<void>((resolve) => (finishDelete = resolve)))
    fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')
    expect(mockSignOut).not.toHaveBeenCalled()

    await act(async () => finishDelete())
    expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' })
  })

  it('signs out through Firebase', async () => {
    await renderLoaded([])
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' }))
  })

  describe('tabs', () => {
    function tabs() {
      return screen.getByRole('navigation', { name: 'Month and goals' })
    }

    it('shows the month tab as current and links the goals of its year', async () => {
      await renderLoaded()
      const month = within(tabs()).getByRole('link', { name: 'November' })
      expect(month).toHaveAttribute('aria-current', 'page')
      expect(month).toHaveAttribute('href', '/2026/11')
      const goals = within(tabs()).getByRole('link', { name: '2026 goals' })
      expect(goals).not.toHaveAttribute('aria-current')
      expect(goals).toHaveAttribute('href', '/2026/goals')
    })

    it('opens the goals tab', async () => {
      const onOpenGoals = vi.fn()
      await renderLoaded(undefined, undefined, onOpenGoals)
      fireEvent.click(within(tabs()).getByRole('link', { name: '2026 goals' }))
      expect(onOpenGoals).toHaveBeenCalledTimes(1)
    })

    it('leaves a modified click on the goals tab to the browser', async () => {
      const onOpenGoals = vi.fn()
      await renderLoaded(undefined, undefined, onOpenGoals)
      const goals = within(tabs()).getByRole('link', { name: '2026 goals' })
      expect(fireEvent.click(goals, { metaKey: true })).toBe(true)
      expect(onOpenGoals).not.toHaveBeenCalled()
    })

    it('shows no goals on the month screen and does not load them', async () => {
      await renderLoaded()
      expect(screen.queryByRole('region', { name: '2026 goals' })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Plan .* goals/ })).toBeNull()
      pull(200)
      await waitFor(() => expect(mockApi.getReview).toHaveBeenCalledTimes(2))
      expect(mockApi.getGoals).not.toHaveBeenCalled()
    })
  })

  describe('pull to refresh', () => {
    const read = { id: 'n4', type: 'next', text: 'Read', createdAt: '2026-11-04T00:00:00.000Z' }

    it('shows Pull to refresh, then Release to refresh, while pulling', async () => {
      await renderLoaded()
      startPull(100)
      expect(screen.getByText('Pull to refresh')).toBeInTheDocument()
      fireEvent.touchMove(screen.getByRole('main'), at(300))
      expect(screen.getByText('Release to refresh')).toBeInTheDocument()
    })

    it('a pull past the threshold refetches and shows a new note with its agent badge', async () => {
      await renderLoaded()
      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip, firestore, run, muse] })
      pull(200)

      const row = (await screen.findByText('Muse note')).closest('li')!
      expect(within(row).getByRole('img', { name: 'Added by an agent' })).toBeInTheDocument()
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
      expect(mockApi.getReview).toHaveBeenLastCalledWith(november)
    })

    it('shows Refreshing… while refetching', async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      expect(screen.getByText('Refreshing…')).toBeInTheDocument()

      await review.resolve([trip, firestore, run])
      expect(screen.queryByText('Refreshing…')).not.toBeInTheDocument()
    })

    it("a short pull doesn't refetch", async () => {
      await renderLoaded()
      pull(100)
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })

    it('a refresh drops a note deleted elsewhere', async () => {
      await renderLoaded()
      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip, run] })
      pull(200)
      await waitFor(() => expect(screen.queryByText('Firestore')).not.toBeInTheDocument())
      expect(screen.getByText('Trip')).toBeInTheDocument()
    })

    it('a failed refresh keeps the notes and says so', async () => {
      await renderLoaded()
      mockApi.getReview.mockRejectedValue(new ApiError(500))
      pull(200)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't refresh. Pull to try again."
      )
      expect(screen.getByText('Trip')).toBeInTheDocument()
      expect(screen.getByText('Firestore')).toBeInTheDocument()
      expect(screen.getByText('Run')).toBeInTheDocument()
      expect(screen.queryByText(/load notes/)).not.toBeInTheDocument()
    })

    it('the next successful refresh clears the failure', async () => {
      await renderLoaded()
      mockApi.getReview.mockRejectedValue(new ApiError(500))
      pull(200)
      await screen.findByRole('alert')

      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip, firestore, run] })
      pull(200)
      await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
      expect(mockApi.getReview).toHaveBeenCalledTimes(3)
    })

    it('a note added during a refresh stays', async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      mockApi.addNote.mockResolvedValue(read)
      addNote('Read')
      expect(await screen.findByText('Read')).toBeInTheDocument()

      await review.resolve([trip, firestore, run])
      expect(within(section('Next steps')).getByText('Read')).toBeInTheDocument()
    })

    it('a note deleted during a refresh stays gone', async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))

      await review.resolve([trip, firestore, run])
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Deleted')

      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('a note deleted before a refresh, and sent during it, stays gone', async () => {
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      const review = deferReview()
      pull(200)
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')

      await review.resolve([trip, firestore, run])
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
    })

    it('a note whose delete is still being sent when a refresh starts stays gone', async () => {
      await renderLoaded()
      let failDelete: () => Promise<void> = async () => {}
      mockApi.deleteNote.mockReturnValue(
        new Promise<void>((_, reject) => {
          failDelete = () => act(async () => reject(new ApiError(500)))
        })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')

      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip, firestore, run] })
      pull(200)
      await waitFor(() => expect(screen.queryByText('Refreshing…')).not.toBeInTheDocument())
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()

      await failDelete()
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('Undo during a refresh keeps the note', async () => {
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      const review = deferReview()
      pull(200)
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

      await review.resolve([trip, firestore, run])
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('a delete that fails during a refresh brings the note back', async () => {
      await renderLoaded()
      mockApi.deleteNote.mockRejectedValue(new ApiError(500))
      const review = deferReview()
      vi.useFakeTimers()
      pull(200)
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      await act(async () => vi.advanceTimersByTime(5000))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')

      await review.resolve([trip, firestore, run])
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it("pulling during a refresh doesn't start another", async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
      await review.resolve([trip, firestore, run])
    })

    it("a horizontal swipe on a note doesn't refresh", async () => {
      await renderLoaded()
      const row = screen.getAllByTestId('note-row-content')[0]
      fireEvent.touchStart(row, at(100, 300))
      fireEvent.touchMove(row, at(100, 150))
      fireEvent.touchEnd(row)
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })

    it('a refresh after the month changes is ignored (smoke test)', async () => {
      const consoleError = vi.spyOn(console, 'error')
      const { unmount } = await renderLoaded()
      const review = deferReview()
      pull(200)
      unmount()

      await expect(review.resolve([trip])).resolves.toBeUndefined()
      expect(consoleError).not.toHaveBeenCalled()
      consoleError.mockRestore()
    })

    it('no pull before the month has loaded', async () => {
      mockApi.getReview.mockReturnValue(new Promise(() => {}))
      render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })
  })

  describe('refresh on return', () => {
    const t0 = new Date('2026-11-16T09:00:00Z')

    function setVisibility(value: 'visible' | 'hidden') {
      Object.defineProperty(document, 'visibilityState', { value, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }

    function returnToApp() {
      act(() => {
        setVisibility('hidden')
        setVisibility('visible')
      })
    }

    function advance(ms: number) {
      vi.setSystemTime(new Date(Date.now() + ms))
    }

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(t0)
    })

    afterEach(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    })

    it('refreshes when coming back after 30 seconds', async () => {
      await renderLoaded()
      mockApi.getReview.mockResolvedValue({ ...november, notes: [trip, firestore, run, muse] })
      advance(30_000)
      returnToApp()

      expect(await screen.findByText('Muse note')).toBeInTheDocument()
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
    })

    it('skips a return within 30 seconds of the load', async () => {
      await renderLoaded()
      advance(29_999)
      returnToApp()
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })

    it('hidden and shown quickly several times refreshes once', async () => {
      await renderLoaded()
      advance(31_000)
      returnToApp()
      returnToApp()
      returnToApp()
      await waitFor(() => expect(screen.queryByText('Refreshing…')).not.toBeInTheDocument())
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
    })

    it('skips a return while a refresh is running', async () => {
      await renderLoaded()
      const review = deferReview()
      advance(31_000)
      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)

      advance(31_000)
      returnToApp()
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
      await review.resolve([trip, firestore, run])
    })

    it('a pull right after an auto-refresh still works', async () => {
      await renderLoaded()
      advance(31_000)
      returnToApp()
      await waitFor(() => expect(screen.queryByText('Refreshing…')).not.toBeInTheDocument())
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)

      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(3)
      await waitFor(() => expect(screen.queryByText('Refreshing…')).not.toBeInTheDocument())
    })

    it('does nothing before the month has loaded', () => {
      mockApi.getReview.mockReturnValue(new Promise(() => {}))
      render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
      advance(31_000)
      returnToApp()
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })

    it('a failed auto-refresh keeps the notes and shows the message', async () => {
      await renderLoaded()
      mockApi.getReview.mockRejectedValue(new ApiError(500))
      advance(31_000)
      returnToApp()

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't refresh. Pull to try again."
      )
      expect(screen.getByText('Trip')).toBeInTheDocument()
      expect(screen.getByText('Firestore')).toBeInTheDocument()
      expect(screen.getByText('Run')).toBeInTheDocument()
    })
  })
})
