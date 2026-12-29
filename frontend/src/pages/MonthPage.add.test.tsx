import { screen, fireEvent, act, within } from '@testing-library/react'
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
import { addNote, monthPageHelpers, november, openAdd, section } from '../testing/monthPage'

const { renderLoaded } = monthPageHelpers(mockApi.getReview)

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
    mockApi.addNote.mockRejectedValue(new ApiError(500))
    addNote('Read')
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not add: API error: 500')
  })
})
