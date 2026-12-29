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
import {
  at,
  addNote,
  firestore,
  monthPageHelpers,
  muse,
  november,
  openAdd,
  pull,
  run,
  section,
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
      mockApi.updateNote.mockRejectedValue(new ApiError(500))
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
      mockApi.updateNote.mockRejectedValue(new ApiError(500))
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
      mockApi.updateNote.mockRejectedValue(new ApiError(404))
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
      mockApi.updateNote.mockRejectedValue(new ApiError(500))
      openEdit('Dinner')
      fireEvent.click(screen.getByRole('button', { name: 'Work' }))
      save()
      expect(await screen.findByRole('alert')).toHaveTextContent('Could not save')
      expect(editButton('Dinner')).toHaveAccessibleDescription('Party')
    })
  })
})
