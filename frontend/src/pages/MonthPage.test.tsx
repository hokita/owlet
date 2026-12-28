import {
  render as rtlRender,
  screen,
  fireEvent,
  act,
  within,
  waitFor,
} from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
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
import NotesProvider from '../NotesProvider'

function Providers({ children }: { children: ReactNode }) {
  return (
    <GoalsProvider>
      <NotesProvider>{children}</NotesProvider>
    </GoalsProvider>
  )
}

function render(ui: ReactElement) {
  return rtlRender(ui, { wrapper: Providers })
}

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

async function renderLoaded(
  notes = [trip, firestore, run],
  onNavigate = vi.fn(),
  onOpenGoals = vi.fn()
) {
  mockApi.getReview.mockResolvedValue({ ...november, notes })
  const view = render(
    <MonthPage month={november} onNavigate={onNavigate} onOpenGoals={onOpenGoals} />
  )
  await screen.findByRole('region', { name: 'Events' })
  return view
}

function sectionCount(name: string) {
  return within(section(name)).queryByTestId('section-count')?.textContent ?? null
}

const ADD_LABELS: Record<string, string> = {
  Events: 'Add event',
  Learned: 'Add learning',
  'Next steps': 'Add next step',
}

function openAdd(sectionName: string) {
  fireEvent.click(
    within(section(sectionName)).getByRole('button', { name: ADD_LABELS[sectionName] })
  )
}

function addNote(text: string, sectionName = 'Events') {
  if (!within(section(sectionName)).queryByRole('textbox', { name: 'New note' }))
    openAdd(sectionName)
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
    mockApi.getReview.mockRejectedValue(new Error('API error: 401'))
    render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Couldn't load notes for November 2026.")
    expect(alert).not.toHaveTextContent('API error')
    expect(screen.queryByRole('status', { name: 'Loading notes' })).not.toBeInTheDocument()
  })

  it('offers no add row after a failed load, and shows them once Retry loads the month', async () => {
    mockApi.getReview.mockRejectedValueOnce(new Error('API error: 500'))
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

  it('adds a note to the section whose add row was used, and keeps the row open', async () => {
    await renderLoaded([])
    const next = { id: 'n4', type: 'next', text: 'Read', createdAt: '2026-11-04T00:00:00.000Z' }
    mockApi.addNote.mockResolvedValue(next)
    addNote('Read', 'Next steps')
    expect(await within(section('Next steps')).findByText('Read')).toBeInTheDocument()
    expect(mockApi.addNote).toHaveBeenCalledWith(november, { type: 'next', text: 'Read' })
    expect(within(section('Next steps')).getByRole('textbox', { name: 'New note' })).toHaveValue('')
  })

  it('keeps one form open at a time, and each section keeps its own draft', async () => {
    await renderLoaded()
    openAdd('Events')
    fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), {
      target: { value: 'half an event' },
    })
    openAdd('Learned')
    expect(screen.getAllByRole('textbox')).toHaveLength(1)
    expect(within(section('Learned')).getByRole('textbox', { name: 'New note' })).toHaveValue('')
    expect(within(section('Events')).getByRole('button', { name: 'Add event' })).toBeInTheDocument()

    openAdd('Events')
    expect(within(section('Events')).getByRole('textbox', { name: 'New note' })).toHaveValue(
      'half an event'
    )
  })

  it('an add still sending when another add row opens lands in its own section', async () => {
    await renderLoaded()
    let finishAdd: (note: unknown) => void = () => {}
    mockApi.addNote.mockReturnValueOnce(new Promise((resolve) => (finishAdd = resolve)))
    addNote('Zoo')
    openAdd('Learned')
    fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), {
      target: { value: 'typing' },
    })

    await act(async () =>
      finishAdd({
        id: 'n9',
        type: 'event',
        text: 'Zoo',
        source: 'app',
        createdAt: '2026-11-09T00:00:00.000Z',
      })
    )
    expect(within(section('Events')).getByText('Zoo')).toBeInTheDocument()
    expect(within(section('Learned')).getByRole('textbox', { name: 'New note' })).toHaveValue(
      'typing'
    )
    openAdd('Events')
    expect(within(section('Events')).getByRole('textbox', { name: 'New note' })).toHaveValue('')
  })

  it("an add that finishes after its form closed doesn't clear the draft typed since", async () => {
    await renderLoaded()
    let finishAdd: (note: unknown) => void = () => {}
    mockApi.addNote.mockReturnValueOnce(new Promise((resolve) => (finishAdd = resolve)))
    addNote('Zoo')
    openAdd('Learned')
    openAdd('Events')
    const events = () => within(section('Events')).getByRole('textbox', { name: 'New note' })
    expect(events()).toHaveValue('Zoo')
    fireEvent.change(events(), { target: { value: 'Zoo trip' } })

    await act(async () =>
      finishAdd({
        id: 'n9',
        type: 'event',
        text: 'Zoo',
        source: 'app',
        createdAt: '2026-11-09T00:00:00.000Z',
      })
    )
    expect(events()).toHaveValue('Zoo trip')
    openAdd('Learned')
    openAdd('Events')
    expect(events()).toHaveValue('Zoo trip')
  })

  it('an add that finishes after its form closed clears the unchanged draft', async () => {
    await renderLoaded()
    let finishAdd: (note: unknown) => void = () => {}
    mockApi.addNote.mockReturnValueOnce(new Promise((resolve) => (finishAdd = resolve)))
    addNote('Zoo')
    openAdd('Learned')
    openAdd('Events')

    await act(async () =>
      finishAdd({
        id: 'n9',
        type: 'event',
        text: 'Zoo',
        source: 'app',
        createdAt: '2026-11-09T00:00:00.000Z',
      })
    )
    expect(within(section('Events')).getByRole('textbox', { name: 'New note' })).toHaveValue('')
  })

  it("a reopened add row can't send the note that is still sending", async () => {
    await renderLoaded()
    mockApi.addNote.mockReturnValue(new Promise(() => {}))
    addNote('Zoo')
    openAdd('Learned')
    openAdd('Events')
    expect(within(section('Events')).getByRole('textbox', { name: 'New note' })).toHaveValue('Zoo')
    expect(within(section('Events')).getByRole('button', { name: 'Add note' })).toBeDisabled()
    fireEvent.submit(within(section('Events')).getByRole('textbox', { name: 'New note' }))
    expect(mockApi.addNote).toHaveBeenCalledTimes(1)
  })

  it('a reopened add row keeps the picked kind until Cancel', async () => {
    await renderLoaded()
    const pressed = (name: string) => screen.getByRole('button', { name })
    openAdd('Events')
    fireEvent.click(pressed('Outing'))
    openAdd('Learned')
    openAdd('Events')
    expect(pressed('Outing')).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    openAdd('Events')
    expect(pressed('Outing')).toHaveAttribute('aria-pressed', 'false')
  })

  it('Cancel closes the add row and drops its draft', async () => {
    await renderLoaded()
    openAdd('Events')
    fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), {
      target: { value: 'never mind' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('textbox', { name: 'New note' })).toBeNull()
    openAdd('Events')
    expect(screen.getByRole('textbox', { name: 'New note' })).toHaveValue('')
  })

  it('opening a note closes an open add row and keeps its draft', async () => {
    await renderLoaded()
    openAdd('Learned')
    fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), {
      target: { value: 'later' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit "Trip"' }))
    expect(screen.queryByRole('textbox', { name: 'New note' })).toBeNull()
    expect(screen.getByRole('textbox', { name: 'Edit note' })).toHaveValue('Trip')
    openAdd('Learned')
    expect(screen.getByRole('textbox', { name: 'New note' })).toHaveValue('later')
  })

  it('shows an error when adding fails', async () => {
    await renderLoaded([])
    mockApi.addNote.mockRejectedValue(new Error('API error: 500'))
    addNote('Read')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add: API error: 500')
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
      mockApi.deleteNote.mockRejectedValue(new Error('API error: 404'))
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
      mockApi.deleteNote.mockRejectedValue(new Error('API error: 500'))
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
      mockApi.getReview.mockRejectedValue(new Error('API error: 500'))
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
      render(<MonthPage month={november} onNavigate={vi.fn()} onOpenGoals={vi.fn()} />)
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

    it('tapping a note opens its editor in place of the row', async () => {
      await renderLoaded()
      openEdit('Trip')
      expect(within(section('Events')).getByRole('textbox', { name: 'Edit note' })).toHaveValue(
        'Trip'
      )
      expect(screen.queryByRole('button', { name: 'Edit "Trip"' })).toBeNull()
      expect(within(section('Events')).getAllByRole('listitem')[0]).toContainElement(editBox())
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
      expect(within(section('Learned')).getByText('Trip!')).toBeInTheDocument()
      expect(within(section('Events')).queryByText('Trip')).not.toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Edit note' })).toBeNull()

      await update.resolve({ ...tripEdited, type: 'learn' })
      expect(within(section('Learned')).getByText('Trip!')).toBeInTheDocument()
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
      expect(screen.queryByRole('textbox', { name: 'Edit note' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Edit "Trip"' })).toBeInTheDocument()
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
      expect(within(section('Learned')).getByText('Trip (Muse)')).toBeInTheDocument()
      await update.resolve({ ...trip, text: 'Trip (Muse)', type: 'learn' })
      expect(within(section('Learned')).getByText('Trip (Muse)')).toBeInTheDocument()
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

    it('the open editor keeps what it opened with after a refresh', async () => {
      await renderLoaded()
      openEdit('Trip')
      const review = deferReview()
      pull(200)
      await review.resolve([{ ...trip, text: 'Trip (Muse)' }, firestore, run])
      expect(editBox()).toHaveValue('Trip')
      save()

      expect(mockApi.updateNote).not.toHaveBeenCalled()
      expect(screen.getByText('Trip (Muse)')).toBeInTheDocument()
    })

    it('a refresh that moves the note being edited keeps the unsaved edits', async () => {
      await renderLoaded([{ ...trip, kind: 'party' }, firestore, run])
      openEdit('Trip')
      setText('Trip draft')
      fireEvent.click(screen.getByRole('button', { name: 'Work' }))
      setMonth('2026-12')
      const review = deferReview()
      pull(200)
      await review.resolve([{ ...trip, type: 'learn' }, firestore, run])

      expect(within(section('Learned')).getByRole('textbox', { name: 'Edit note' })).toHaveValue(
        'Trip draft'
      )
      expect(screen.getByRole('button', { name: 'Work' })).toHaveAttribute('aria-pressed', 'true')
      expect(screen.getByLabelText('Month')).toHaveValue('2026-12')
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

    it("Cancel and Escape return focus to the note's Edit button", async () => {
      await renderLoaded()
      openEdit('Trip')
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByRole('button', { name: 'Edit "Trip"' })).toHaveFocus()

      openEdit('Run')
      fireEvent.keyDown(editBox(), { key: 'Escape' })
      expect(screen.getByRole('button', { name: 'Edit "Run"' })).toHaveFocus()
    })

    it('saving focuses the add row of the section the note lands in', async () => {
      await renderLoaded()
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Trip')
      fireEvent.click(screen.getByRole('button', { name: 'next' }))
      save()
      expect(
        within(section('Next steps')).getByRole('button', { name: 'Add next step' })
      ).toHaveFocus()

      openEdit('Run')
      setMonth('2026-12')
      save()
      expect(within(section('Events')).getByRole('button', { name: 'Add event' })).toHaveFocus()
    })

    it('saving nothing changed returns focus to the note', async () => {
      await renderLoaded()
      openEdit('Trip')
      save()
      expect(screen.getByRole('button', { name: 'Edit "Trip"' })).toHaveFocus()
    })

    it('offers no Delete for the note being edited until the editor closes', async () => {
      await renderLoaded()
      openEdit('Trip')
      expect(screen.queryByRole('button', { name: 'Delete "Trip"' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.getByRole('button', { name: 'Delete "Trip"' })).toBeInTheDocument()
    })

    it('deleting another note keeps edit mode', async () => {
      await renderLoaded()
      openEdit('Trip')
      fireEvent.click(screen.getByRole('button', { name: 'Delete "Run"' }))
      expect(editBox()).toHaveValue('Trip')
    })

    it('saves an old one-line note with a new line break', async () => {
      await renderLoaded()
      mockApi.updateNote.mockResolvedValue({ ...trip, text: 'Trip\nday 1' })
      openEdit('Trip')
      setText('Trip\nday 1')
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { text: 'Trip\nday 1' })
      await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit note' })).toBeNull())
    })

    it("a note can't be deleted while its save is in flight", async () => {
      await renderLoaded()
      const update = deferUpdate()
      openEdit('Trip')
      setText('Trip!')
      save()

      expect(screen.getByRole('button', { name: 'Delete "Trip!"' })).toBeDisabled()
      const row = screen.getAllByTestId('note-row-content')[0]
      fireEvent.touchStart(row, at(100, 300))
      fireEvent.touchMove(row, at(100, 150))
      fireEvent.touchEnd(row)
      expect(within(section('Events')).getByText('Trip!')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()

      await update.resolve(tripEdited)
      expect(screen.getByRole('button', { name: 'Delete "Trip!"' })).toBeEnabled()
      expect(mockApi.deleteNote).not.toHaveBeenCalled()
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
      expect(screen.queryByRole('textbox', { name: 'Edit note' })).toBeNull()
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

    const editButton = (text: string) => screen.getByRole('button', { name: `Edit "${text}"` })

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
      openAdd('Events')
      fireEvent.click(screen.getByRole('button', { name: 'Outing' }))
      addNote('Zoo')
      expect(mockApi.addNote).toHaveBeenCalledWith(november, {
        type: 'event',
        text: 'Zoo',
        kind: 'outing',
      })
      expect(
        await within(section('Events')).findByRole('button', { name: 'Edit "Zoo"' })
      ).toHaveAccessibleDescription('Outing')
    })

    it('changes the kind and shows it before the save returns', async () => {
      await renderLoaded([party])
      mockApi.updateNote.mockReturnValue(new Promise(() => {}))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'Work' }))
      save()
      expect(mockApi.updateNote).toHaveBeenCalledWith(november, 'n1', { kind: 'work' })
      expect(editButton('Dinner')).toHaveAccessibleDescription('Work')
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
      expect(within(section('Learned')).getByText('Dinner')).toBeInTheDocument()
      expect(editButton('Dinner')).not.toHaveAttribute('aria-describedby')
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
      expect(editButton('Dinner')).toHaveAccessibleDescription('Dev')
    })

    describe('with a kind the app does not know', () => {
      const legacy = { ...trip, text: 'Guitar', source: 'app', kind: 'hobby' }

      it('shows the text without a kind', async () => {
        await renderLoaded([legacy])
        expect(editButton('Guitar')).not.toHaveAttribute('aria-describedby')
        expect(editButton('Guitar').textContent).toBe('Guitar')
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
      expect(editButton('Dinner')).toHaveAccessibleDescription('Party')
    })
  })
})
