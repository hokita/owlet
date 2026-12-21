import {
  render as rtlRender,
  screen,
  fireEvent,
  act,
  within,
  waitFor,
} from '@testing-library/react'
import type { ReactElement } from 'react'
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

import MonthPage from './MonthPage'
import GoalsProvider from '../GoalsProvider'

function render(ui: ReactElement) {
  return rtlRender(ui, { wrapper: GoalsProvider })
}
import {
  installFakeResizeObserver,
  setFormHeight,
  triggerResize,
  uninstallFakeResizeObserver,
} from '../testing/fakeResizeObserver'

const november = { year: 2026, month: 11 }
const trip = { id: 'n1', type: 'event', text: 'Trip', createdAt: '2026-11-01T00:00:00.000Z' }
const firestore = {
  id: 'n2',
  type: 'learn',
  text: 'Firestore',
  createdAt: '2026-11-02T00:00:00.000Z',
}
const run = { id: 'n3', type: 'event', text: 'Run', createdAt: '2026-11-03T00:00:00.000Z' }

function section(name: string) {
  return screen.getByRole('region', { name })
}

async function renderLoaded(notes = [trip, firestore, run], onNavigate = vi.fn()) {
  mockApi.getReview.mockResolvedValue({ ...november, notes })
  const view = render(<MonthPage month={november} onNavigate={onNavigate} />)
  await screen.findByRole('region', { name: 'Events' })
  return view
}

function addNote(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
}

const muse = {
  id: 'n5',
  type: 'learn',
  text: 'Muse note',
  source: 'api',
  createdAt: '2026-11-05T00:00:00.000Z',
}

const at = (y: number, x = 100) => ({ touches: [{ clientX: x, clientY: y }] })

function startPull(dy: number) {
  const main = screen.getByRole('main')
  fireEvent.touchStart(main, at(100))
  fireEvent.touchMove(main, at(100 + dy))
}

function pull(dy: number) {
  startPull(dy)
  fireEvent.touchEnd(screen.getByRole('main'))
}

function deferReview() {
  let resolve: (notes: unknown[]) => Promise<void> = async () => {}
  mockApi.getReview.mockReturnValue(
    new Promise((r) => {
      resolve = (notes) => act(async () => r({ ...november, notes }))
    })
  )
  return { resolve: (notes: unknown[]) => resolve(notes) }
}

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
    uninstallFakeResizeObserver()
  })

  it('shows the month and its notes grouped by type', async () => {
    await renderLoaded()
    expect(mockApi.getReview).toHaveBeenCalledWith(november)
    expect(screen.getByRole('heading', { name: 'November 2026' })).toBeInTheDocument()
    const events = within(section('Events')).getAllByRole('listitem')
    expect(events.map((li) => li.textContent)).toEqual([
      expect.stringContaining('Trip'),
      expect.stringContaining('Run'),
    ])
    expect(within(section('Learns')).getByText('Firestore')).toBeInTheDocument()
    expect(within(section('Nexts')).getByText('Nothing yet')).toBeInTheDocument()
  })

  it('shows an error when loading fails', async () => {
    mockApi.getReview.mockRejectedValue(new Error('API error: 401'))
    render(<MonthPage month={november} onNavigate={vi.fn()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load: API error: 401')
  })

  describe('when loading fails', () => {
    const added = { id: 'n4', type: 'next', text: 'Read', createdAt: '2026-11-04T00:00:00.000Z' }

    async function renderFailedLoad() {
      mockApi.getReview.mockRejectedValueOnce(new Error('API error: 500'))
      render(<MonthPage month={november} onNavigate={vi.fn()} />)
      await screen.findByRole('button', { name: 'Retry' })
    }

    it('keeps the load error and shows no partial month after adding a note', async () => {
      await renderFailedLoad()
      mockApi.addNote.mockResolvedValue(added)
      addNote('Read')
      await waitFor(() => expect(screen.getByRole('textbox', { name: 'New note' })).toHaveValue(''))

      expect(screen.getByRole('alert')).toHaveTextContent('Could not load: API error: 500')
      expect(screen.queryByRole('region', { name: 'Events' })).not.toBeInTheDocument()
      expect(screen.queryByText('Nothing yet')).not.toBeInTheDocument()
    })

    it('Retry loads the month, including notes added meanwhile', async () => {
      await renderFailedLoad()
      mockApi.addNote.mockResolvedValue(added)
      addNote('Read')
      await waitFor(() => expect(mockApi.addNote).toHaveBeenCalled())

      mockApi.getReview.mockResolvedValueOnce({ ...november, notes: [trip, firestore] })
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

      await screen.findByRole('region', { name: 'Events' })
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
      expect(within(section('Learns')).getByText('Firestore')).toBeInTheDocument()
      expect(within(section('Nexts')).getByText('Read')).toBeInTheDocument()
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })

  it('goes to the previous and next month', async () => {
    const onNavigate = vi.fn()
    await renderLoaded([], onNavigate)
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(onNavigate).toHaveBeenCalledWith({ year: 2026, month: 10 })
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }))
    expect(onNavigate).toHaveBeenCalledWith({ year: 2026, month: 12 })
  })

  it('adds a note to its section', async () => {
    await renderLoaded([])
    const next = { id: 'n4', type: 'next', text: 'Read', createdAt: '2026-11-04T00:00:00.000Z' }
    mockApi.addNote.mockResolvedValue(next)
    fireEvent.click(screen.getByRole('button', { name: 'next' }))
    addNote('Read')
    expect(await within(section('Nexts')).findByText('Read')).toBeInTheDocument()
    expect(mockApi.addNote).toHaveBeenCalledWith(november, { type: 'next', text: 'Read' })
  })

  describe('adding before the month has loaded', () => {
    const added = { id: 'n4', type: 'event', text: 'Early', createdAt: '2026-11-04T00:00:00.000Z' }

    function renderWithPendingRequests() {
      let resolveLoad: (review: unknown) => void = () => {}
      let resolveAdd: (note: unknown) => void = () => {}
      mockApi.getReview.mockReturnValue(new Promise((resolve) => (resolveLoad = resolve)))
      mockApi.addNote.mockReturnValue(new Promise((resolve) => (resolveAdd = resolve)))
      render(<MonthPage month={november} onNavigate={vi.fn()} />)
      return {
        finishLoad: (notes: unknown[]) => act(async () => resolveLoad({ ...november, notes })),
        finishAdd: () => act(async () => resolveAdd(added)),
      }
    }

    it('shows the note once when the load lands first and already includes it', async () => {
      const { finishLoad, finishAdd } = renderWithPendingRequests()
      addNote('Early')
      await finishLoad([trip, added])
      await finishAdd()

      expect(within(section('Events')).getAllByText('Early')).toHaveLength(1)
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('shows the note once when the add lands first and the load includes it', async () => {
      const { finishLoad, finishAdd } = renderWithPendingRequests()
      addNote('Early')
      await finishAdd()
      await finishLoad([trip, added])

      expect(within(section('Events')).getAllByText('Early')).toHaveLength(1)
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('keeps the note when the load does not include it yet', async () => {
      const { finishLoad, finishAdd } = renderWithPendingRequests()
      addNote('Early')
      await finishAdd()
      await finishLoad([trip])

      expect(await within(section('Events')).findByText('Early')).toBeInTheDocument()
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })
  })

  it('shows an error when adding fails', async () => {
    await renderLoaded([])
    mockApi.addNote.mockRejectedValue(new Error('API error: 500'))
    addNote('Read')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add: API error: 500')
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

    it('places the toast above the Composer it measured', async () => {
      installFakeResizeObserver()
      setFormHeight(208)
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      const toast = screen.getByRole('status')
      expect(toast.style.getPropertyValue('--composer-height')).toBe('208px')
      expect(toast.className).toContain(
        'bottom-[calc(var(--composer-height)+0.5rem+var(--keyboard-inset))]'
      )
    })

    it('lifts the Undo toast above the on-screen keyboard', async () => {
      mockKeyboardInset.mockReturnValue(300)
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      expect(screen.getByRole('status').style.getPropertyValue('--keyboard-inset')).toBe('300px')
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

    it('restores the row and shows an error when the delete fails', async () => {
      await renderLoaded()
      mockApi.deleteNote.mockRejectedValue(new Error('API error: 500'))
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      await act(async () => vi.advanceTimersByTime(5000))

      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Could not delete: API error: 500')
    })
  })

  it('pads the list so the last note can scroll above the Composer', async () => {
    installFakeResizeObserver()
    setFormHeight(208)
    await renderLoaded()
    expect(screen.getByRole('main').style.paddingBottom).toBe('calc(208px + 4rem)')
  })

  it('uses the default height before the Composer reports one', async () => {
    await renderLoaded()
    expect(screen.getByRole('main').style.paddingBottom).toBe('calc(112px + 4rem)')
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

  it('sends a pending goal delete before signing out', async () => {
    mockApi.getGoals.mockResolvedValue({
      year: 2026,
      goals: [{ id: 'g1', text: 'Run', source: 'app', createdAt: '2026-01-01T00:00:00.000Z' }],
    })
    await renderLoaded()
    let finishDelete: () => void = () => {}
    mockApi.deleteGoal.mockReturnValue(new Promise<void>((resolve) => (finishDelete = resolve)))
    fireEvent.click(await screen.findByRole('button', { name: 'Delete goal "Run"' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))

    expect(mockApi.deleteGoal).toHaveBeenCalledWith(2026, 'g1')
    expect(mockSignOut).not.toHaveBeenCalled()

    await act(async () => finishDelete())
    expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' })
  })

  it('signs out through Firebase', async () => {
    await renderLoaded([])
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith({ name: 'auth' }))
  })

  describe('goals', () => {
    const goal = {
      id: 'g1',
      text: 'Run a half marathon',
      source: 'app',
      createdAt: '2026-01-01T00:00:00.000Z',
    }
    const december = { year: 2026, month: 12 }

    it("shows the year's goals above Events", async () => {
      mockApi.getGoals.mockResolvedValue({ year: 2026, goals: [goal] })
      await renderLoaded()
      const goals = section('2026 goals')
      expect(await within(goals).findByText('Run a half marathon')).toBeInTheDocument()
      expect(mockApi.getGoals).toHaveBeenCalledWith(2026)
      expect(
        goals.compareDocumentPosition(section('Events')) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    })

    it('loads the goals of the month year', async () => {
      mockApi.getReview.mockResolvedValue({ year: 2027, month: 1, notes: [] })
      render(<MonthPage month={{ year: 2027, month: 1 }} onNavigate={vi.fn()} />)
      expect(await screen.findByRole('region', { name: '2027 goals' })).toBeInTheDocument()
      expect(mockApi.getGoals).toHaveBeenCalledWith(2027)
      expect(mockApi.getGoals).not.toHaveBeenCalledWith(2026)
    })

    it('keeps the notes when the goals fail to load', async () => {
      mockApi.getGoals.mockRejectedValue(new Error('API error: 500'))
      await renderLoaded()
      expect(await within(section('2026 goals')).findByRole('alert')).toHaveTextContent(
        "Couldn't load goals"
      )
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('a pull to refresh also refreshes the goals', async () => {
      await renderLoaded()
      await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(1))
      mockApi.getGoals.mockResolvedValue({ year: 2026, goals: [goal] })
      pull(200)
      expect(await screen.findByText('Run a half marathon')).toBeInTheDocument()
      expect(mockApi.getGoals).toHaveBeenCalledTimes(2)
    })

    it('in December links to planning next year', async () => {
      const onNavigate = vi.fn()
      mockApi.getReview.mockResolvedValue({ ...december, notes: [] })
      render(<MonthPage month={december} onNavigate={onNavigate} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Plan 2027 goals →' }))
      expect(onNavigate).toHaveBeenCalledWith({ year: 2027, month: 1 })
    })

    it.each([
      { year: 2026, month: 11 },
      { year: 2027, month: 1 },
    ])('has no planning link in $year-$month', async (month) => {
      mockApi.getReview.mockResolvedValue({ ...month, notes: [] })
      render(<MonthPage month={month} onNavigate={vi.fn()} />)
      await screen.findByRole('region', { name: 'Events' })
      expect(screen.queryByRole('button', { name: /^Plan .* goals/ })).toBeNull()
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
      mockApi.getReview.mockRejectedValue(new Error('API error: 500'))
      pull(200)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Couldn't refresh. Pull to try again."
      )
      expect(screen.getByText('Trip')).toBeInTheDocument()
      expect(screen.getByText('Firestore')).toBeInTheDocument()
      expect(screen.getByText('Run')).toBeInTheDocument()
      expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument()
    })

    it('the next successful refresh clears the failure', async () => {
      await renderLoaded()
      mockApi.getReview.mockRejectedValue(new Error('API error: 500'))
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
      expect(within(section('Nexts')).getByText('Read')).toBeInTheDocument()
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
          failDelete = () => act(async () => reject(new Error('API error: 500')))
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
      mockApi.deleteNote.mockRejectedValue(new Error('API error: 500'))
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
      render(<MonthPage month={november} onNavigate={vi.fn()} />)
      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })
  })

  describe('editing', () => {
    const tripEdited = { ...trip, text: 'Trip!', source: 'app' }

    const editBox = () => screen.getByRole('textbox', { name: 'Edit note' })

    function openEdit(text: string) {
      fireEvent.click(screen.getByRole('button', { name: `Edit "${text}"` }))
    }

    function setText(text: string) {
      fireEvent.change(editBox(), { target: { value: text } })
    }

    function setMonth(value: string) {
      fireEvent.change(screen.getByLabelText('Month'), { target: { value } })
    }

    function save() {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    }

    function deferUpdate() {
      let settle: (fn: (r: (v: unknown) => void, j: (e: Error) => void) => void) => void = () => {}
      mockApi.updateNote.mockReturnValueOnce(
        new Promise((res, rej) => (settle = (fn) => fn(res, rej)))
      )
      return {
        resolve: (note: unknown) => act(async () => settle((res) => res(note))),
        reject: (message: string) => act(async () => settle((_, rej) => rej(new Error(message)))),
      }
    }

    it('tapping a note opens it in the Composer and highlights it', async () => {
      await renderLoaded()
      openEdit('Trip')
      expect(screen.getByText('Editing')).toBeInTheDocument()
      expect(editBox()).toHaveValue('Trip')
      expect(screen.getByRole('button', { name: 'Edit "Trip"' }).closest('li')).toHaveAttribute(
        'aria-current',
        'true'
      )
    })

    it('saving a text and type change updates the row in place', async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      fireEvent.click(screen.getByRole('button', { name: 'learn' }))
      save()

      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', {
        text: 'Trip!',
        type: 'learn',
      })
      expect(within(section('Learns')).getByText('Trip!')).toBeInTheDocument()
      expect(within(section('Events')).queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'New note' })).toBeInTheDocument()

      await update.resolve({ ...tripEdited, type: 'learn' })
      expect(within(section('Learns')).getByText('Trip!')).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('Enter saves', async () => {
      await renderLoaded()
      mockApi.updateNote.mockResolvedValue(tripEdited)
      openEdit('Trip')
      setText('Trip!')
      fireEvent.submit(editBox())
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { text: 'Trip!' })
      expect(await screen.findByText('Trip!')).toBeInTheDocument()
    })

    it('saving nothing changed sends nothing', async () => {
      await renderLoaded()
      openEdit('Trip')
      save()
      expect(mockApi.updateNote).not.toHaveBeenCalled()
      expect(screen.getByRole('textbox', { name: 'New note' })).toBeInTheDocument()
    })

    it('moving shows the notice and removes the row', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      const update = deferUpdate()
      openEdit('Trip')
      setMonth('2026-12')
      save()

      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', {
        moveTo: { year: 2026, month: 12 },
      })
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()

      await update.resolve(trip)
      expect(screen.getByRole('status')).toHaveTextContent('Saved and moved to Dec 2026')
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()

      await act(async () => vi.advanceTimersByTime(5000))
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('moving to the same month is an in-place edit', async () => {
      await renderLoaded()
      mockApi.updateNote.mockResolvedValue(tripEdited)
      openEdit('Trip')
      setText('Trip!')
      setMonth('2026-11')
      save()

      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { text: 'Trip!' })
      expect(await within(section('Events')).findByText('Trip!')).toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('a failed save puts the note back and shows an error', async () => {
      await renderLoaded()
      mockApi.updateNote.mockRejectedValue(new Error('API error: 500'))
      openEdit('Trip')
      setText('Trip!')
      fireEvent.click(screen.getByRole('button', { name: 'learn' }))
      save()

      expect(await screen.findByRole('alert')).toHaveTextContent('Could not save: API error: 500')
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
    })

    it('a failed move puts the note back and shows an error', async () => {
      await renderLoaded()
      mockApi.updateNote.mockRejectedValue(new Error('API error: 500'))
      openEdit('Trip')
      setMonth('2026-12')
      save()

      expect(await screen.findByRole('alert')).toHaveTextContent('Could not save: API error: 500')
      const events = within(section('Events')).getAllByRole('listitem')
      expect(events[0]).toHaveTextContent('Trip')
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
    })

    it('a save of a deleted note removes it and says so', async () => {
      await renderLoaded()
      mockApi.updateNote.mockRejectedValue(new Error('API error: 404'))
      openEdit('Trip')
      setText('Trip!')
      save()

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not save: the note no longer exists'
      )
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
    })

    it('a save of a deleted note clears its Undo so it cannot come back', async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip!"' }))
      expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()

      await update.reject('API error: 404')
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
      expect(screen.queryByRole('status')).not.toBeInTheDocument()
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not save: the note no longer exists'
      )
      await act(async () => vi.advanceTimersByTime(6000))
      expect(mockApi.deleteNote).not.toHaveBeenCalled()
    })

    it('saving after a refresh sends only the fields the user changed', async () => {
      await renderLoaded()
      openEdit('Trip')
      const review = deferReview()
      pull(200)
      await review.resolve([{ ...trip, text: 'Trip (Muse)' }, firestore, run])
      const update = deferUpdate()
      fireEvent.click(screen.getByRole('button', { name: 'learn' }))
      save()

      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { type: 'learn' })
      expect(within(section('Learns')).getByText('Trip (Muse)')).toBeInTheDocument()
      await update.resolve({ ...trip, text: 'Trip (Muse)', type: 'learn' })
      expect(within(section('Learns')).getByText('Trip (Muse)')).toBeInTheDocument()
    })

    it('saving with nothing changed after a refresh sends nothing', async () => {
      await renderLoaded()
      openEdit('Trip')
      const review = deferReview()
      pull(200)
      await review.resolve([{ ...trip, text: 'Trip (Muse)' }, firestore, run])
      save()

      expect(mockApi.updateNote).not.toHaveBeenCalled()
      expect(screen.getByText('Trip (Muse)')).toBeInTheDocument()
    })

    it('tapping the open note again after a refresh keeps what it opened with', async () => {
      await renderLoaded()
      openEdit('Trip')
      const review = deferReview()
      pull(200)
      await review.resolve([{ ...trip, text: 'Trip (Muse)' }, firestore, run])
      openEdit('Trip (Muse)')
      save()

      expect(mockApi.updateNote).not.toHaveBeenCalled()
      expect(screen.getByText('Trip (Muse)')).toBeInTheDocument()
    })

    it('the agent badge stays after an edit', async () => {
      await renderLoaded([trip, muse])
      const update = deferUpdate()
      openEdit('Muse note')
      setText('Muse note!')
      save()

      const badge = () =>
        within(screen.getByText('Muse note!').closest('li')!).getByRole('img', {
          name: 'Added by an agent',
        })
      expect(badge()).toBeInTheDocument()
      await update.resolve({ ...muse, text: 'Muse note!', source: 'api' })
      expect(badge()).toBeInTheDocument()
    })

    it('a refresh during a save keeps the edit', async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()

      await review.resolve([trip, firestore, run])
      expect(within(section('Events')).getByText('Trip!')).toBeInTheDocument()
      await update.resolve(tripEdited)
      expect(within(section('Events')).getByText('Trip!')).toBeInTheDocument()
    })

    it.each(['the save', 'the refresh'])(
      'a refresh started during a save keeps the edit (%s answers first)',
      async (first) => {
        await renderLoaded()
        const update = deferUpdate()
        openEdit('Trip')
        setText('Trip!')
        save()
        const review = deferReview()
        pull(200)

        if (first === 'the save') {
          await update.resolve(tripEdited)
          await review.resolve([trip, firestore, run])
        } else {
          await review.resolve([trip, firestore, run])
          await update.resolve(tripEdited)
        }
        expect(within(section('Events')).getByText('Trip!')).toBeInTheDocument()
        expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      }
    )

    it("a moved note doesn't come back on a refresh", async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setMonth('2026-12')
      save()
      const review = deferReview()
      pull(200)

      await review.resolve([trip, firestore, run])
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      await update.resolve(trip)
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
    })

    it("a note moved during a refresh doesn't come back", async () => {
      await renderLoaded()
      const review = deferReview()
      pull(200)
      const update = deferUpdate()
      openEdit('Trip')
      setMonth('2026-12')
      save()

      await review.resolve([trip, firestore, run])
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      await update.resolve(trip)
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
    })

    it.each(['an edit', 'a move'])(
      'a failed save during a refresh still reverts (%s)',
      async (kind) => {
        await renderLoaded()
        const update = deferUpdate()
        openEdit('Trip')
        if (kind === 'an edit') setText('Trip!')
        else setMonth('2026-12')
        save()
        const review = deferReview()
        pull(200)

        await update.reject('API error: 500')
        await review.resolve([trip, firestore, run])
        expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
        expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent('Could not save: API error: 500')
      }
    )

    it('deleting the note being edited ends edit mode', async () => {
      await renderLoaded()
      openEdit('Trip')
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip"' }))
      expect(screen.queryByText('Editing')).not.toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: 'New note' })).toBeInTheDocument()
    })

    it('deleting another note keeps edit mode', async () => {
      await renderLoaded()
      openEdit('Trip')
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(editBox()).toHaveValue('Trip')
    })

    it('lifts the toast above the taller Composer while editing', async () => {
      installFakeResizeObserver()
      setFormHeight(112)
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(screen.getByRole('status').style.getPropertyValue('--composer-height')).toBe('112px')
      openEdit('Trip')
      setFormHeight(144)
      triggerResize()
      expect(screen.getByRole('status').style.getPropertyValue('--composer-height')).toBe('144px')
    })

    it('saves an old one-line note with a new line break', async () => {
      await renderLoaded()
      mockApi.updateNote.mockResolvedValue({ ...trip, text: 'Trip\nday 1' })
      openEdit('Trip')
      setText('Trip\nday 1')
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { text: 'Trip\nday 1' })
      await waitFor(() => expect(screen.queryByText('Editing')).not.toBeInTheDocument())
    })

    it('Undo after a save restores the saved copy', async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip!"' }))

      await update.resolve(tripEdited)
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(within(section('Events')).getByText('Trip!')).toBeInTheDocument()
    })

    it('Undo after a failed save restores the previous copy', async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip!"' }))

      await update.reject('API error: 500')
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
    })

    it('a failed delete sent during a failed save restores the last saved copy', async () => {
      await renderLoaded()
      const update = deferUpdate()
      let failDelete: () => Promise<void> = async () => {}
      mockApi.deleteNote.mockReturnValue(
        new Promise<void>((_, reject) => {
          failDelete = () => act(async () => reject(new Error('API error: 500')))
        })
      )
      openEdit('Trip')
      setText('Trip!')
      fireEvent.click(screen.getByRole('button', { name: 'learn' }))
      save()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Trip!"' }))
      await act(async () => vi.advanceTimersByTime(5000))
      expect(mockApi.deleteNote).toHaveBeenCalledWith(november, 'n1')

      await update.reject('API error: 500')
      expect(screen.queryByText('Trip')).not.toBeInTheDocument()
      await failDelete()

      expect(within(section('Events')).getByText('Trip')).toBeInTheDocument()
      expect(screen.queryByText('Trip!')).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent('Could not delete: API error: 500')
    })

    it("a note can't be edited again while its save is in flight", async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()

      expect(screen.getByRole('button', { name: 'Edit "Trip!"' })).toBeDisabled()
      await update.resolve(tripEdited)
      expect(screen.getByRole('button', { name: 'Edit "Trip!"' })).toBeEnabled()
    })

    it("a swipe on a note doesn't open it", async () => {
      await renderLoaded()
      const row = screen.getAllByTestId('note-row-content')[0]
      fireEvent.touchStart(row, at(100, 300))
      fireEvent.touchMove(row, at(100, 250))
      fireEvent.touchEnd(row)
      openEdit('Trip')
      expect(screen.queryByText('Editing')).not.toBeInTheDocument()
    })

    it('pull to refresh still works while editing', async () => {
      await renderLoaded()
      openEdit('Trip')
      setText('Trip draft')
      const review = deferReview()
      pull(200)
      expect(mockApi.getReview).toHaveBeenCalledTimes(2)

      await review.resolve([trip, firestore, run])
      expect(editBox()).toHaveValue('Trip draft')
    })

    it('the Undo toast replaces the moved notice', async () => {
      await renderLoaded()
      mockApi.updateNote.mockResolvedValue(trip)
      openEdit('Trip')
      setMonth('2026-12')
      save()
      expect(await screen.findByRole('status')).toHaveTextContent('Saved and moved to Dec 2026')

      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(screen.getAllByRole('status')).toHaveLength(1)
      expect(screen.getByRole('status')).toHaveTextContent('Deleted')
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

    it('refreshes the goals too when coming back', async () => {
      await renderLoaded()
      await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(1))
      advance(30_000)
      returnToApp()
      await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(2))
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
      render(<MonthPage month={november} onNavigate={vi.fn()} />)
      advance(31_000)
      returnToApp()
      expect(mockApi.getReview).toHaveBeenCalledTimes(1)
    })

    it('a failed auto-refresh keeps the notes and shows the message', async () => {
      await renderLoaded()
      mockApi.getReview.mockRejectedValue(new Error('API error: 500'))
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

  describe('kinds', () => {
    const party = { ...trip, text: 'Dinner', source: 'app', kind: 'party' }

    function openEdit(text: string) {
      fireEvent.click(screen.getByRole('button', { name: `Edit "${text}"` }))
    }

    function save() {
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    }

    const rowOf = (text: string) =>
      screen.getByRole('button', { name: `Edit "${text}"` }).closest('li') as HTMLElement

    it('adds an event with a kind', async () => {
      await renderLoaded()
      mockApi.addNote.mockResolvedValue({
        id: 'n9',
        type: 'event',
        text: 'Zoo',
        kind: 'outing',
        source: 'app',
        createdAt: '2026-11-09T00:00:00.000Z',
      })
      fireEvent.click(screen.getByRole('button', { name: 'Outing' }))
      addNote('Zoo')
      expect(mockApi.addNote).toHaveBeenCalledWith(november, {
        type: 'event',
        text: 'Zoo',
        kind: 'outing',
      })
      expect(await within(section('Events')).findByRole('img', { name: 'Outing' })).toBeVisible()
    })

    it('changes the kind and shows it before the save returns', async () => {
      await renderLoaded([party])
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'Work' }))
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { kind: 'work' })
      expect(within(rowOf('Dinner')).getByRole('img', { name: 'Work' })).toBeInTheDocument()
    })

    it('clears the kind when the type changes to learn', async () => {
      await renderLoaded([party])
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'learn' }))
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', {
        type: 'learn',
        kind: null,
      })
      expect(within(section('Learns')).getByText('Dinner')).toBeInTheDocument()
      expect(within(rowOf('Dinner')).queryByRole('img')).toBeNull()
    })

    it('sends no kind on a text-only edit', async () => {
      await renderLoaded()
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Trip')
      fireEvent.change(screen.getByRole('textbox', { name: 'Edit note' }), {
        target: { value: 'Trip!' },
      })
      save()
      expect(mockApi.updateNote.mock.calls[0][2]).toEqual({ text: 'Trip!' })
    })

    it('changes the kind to dev', async () => {
      await renderLoaded([party])
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'Dev' }))
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { kind: 'dev' })
      expect(within(rowOf('Dinner')).getByRole('img', { name: 'Dev' })).toBeInTheDocument()
    })

    describe('with a kind the app does not know', () => {
      const legacy = { ...trip, text: 'Guitar', source: 'app', kind: 'hobby' }

      it('shows the text without an emoji', async () => {
        await renderLoaded([legacy])
        expect(within(rowOf('Guitar')).queryByRole('img')).toBeNull()
      })

      it('opens the edit sheet with no kind pressed', async () => {
        await renderLoaded([legacy])
        openEdit('Guitar')
        const kinds = within(screen.getByRole('group', { name: 'Kind' })).getAllByRole('button')
        expect(kinds.filter((b) => b.getAttribute('aria-pressed') === 'true')).toEqual([])
      })

      it('sends no kind on a text-only edit', async () => {
        await renderLoaded([legacy])
        mockApi.updateNote.mockReturnValue(new Promise(() => {}))
        openEdit('Guitar')
        fireEvent.change(screen.getByRole('textbox', { name: 'Edit note' }), {
          target: { value: 'Bass' },
        })
        save()
        expect(mockApi.updateNote.mock.calls[0][2]).toEqual({ text: 'Bass' })
      })
    })

    it('puts the previous kind back when the save fails', async () => {
      await renderLoaded([party])
      mockApi.updateNote.mockRejectedValue(new Error('API error: 500'))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'Work' }))
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
      expect(within(rowOf('Dinner')).getByRole('img', { name: 'Party' })).toBeInTheDocument()
    })
  })
})
