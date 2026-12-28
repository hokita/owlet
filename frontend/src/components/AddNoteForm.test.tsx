import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AddNoteForm from './AddNoteForm'

function form(props: Partial<ComponentProps<typeof AddNoteForm>> = {}) {
  return (
    <AddNoteForm
      type="event"
      initialText=""
      onDraftChange={vi.fn()}
      onAdd={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
      {...props}
    />
  )
}

const textbox = () => screen.getByRole('textbox', { name: 'New note' })
const addButton = () => screen.getByRole('button', { name: 'Add note' })
const kindButton = (name: string) => screen.getByRole('button', { name })
const KINDS = ['Party', 'Work', 'Family', 'Outing', 'Personal', 'Dev']
const pressedKinds = () =>
  KINDS.filter((name) => kindButton(name).getAttribute('aria-pressed') === 'true')

function type(text: string) {
  fireEvent.change(textbox(), { target: { value: text } })
}

describe('AddNoteForm', () => {
  it('opens focused on an empty one-line note box', () => {
    render(form())
    expect(textbox()).toHaveFocus()
    expect(textbox().tagName).toBe('TEXTAREA')
    expect(textbox()).toHaveAttribute('rows', '1')
    expect(textbox()).toHaveAttribute('maxlength', '500')
    expect(textbox()).toHaveAttribute('enterkeyhint', 'enter')
    expect(textbox()).toHaveAttribute('placeholder', 'Note…')
    expect(textbox()).toHaveClass('min-h-11', 'text-base')
  })

  it("adds the trimmed text with the section's type, then clears and stays open", async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    render(form({ type: 'learn', onAdd, onClose }))
    type('  Firestore  ')
    fireEvent.click(addButton())

    expect(onAdd).toHaveBeenCalledWith({ type: 'learn', text: 'Firestore' })
    await waitFor(() => expect(textbox()).toHaveValue(''))
    expect(textbox()).toHaveFocus()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('starts from the draft it is given and reports every change', () => {
    const onDraftChange = vi.fn()
    render(form({ initialText: 'half typed', onDraftChange }))
    expect(textbox()).toHaveValue('half typed')
    type('half typed more')
    expect(onDraftChange).toHaveBeenLastCalledWith('half typed more')
  })

  it('reports an empty draft after a successful add', async () => {
    const onDraftChange = vi.fn()
    render(form({ onDraftChange }))
    type('Trip')
    fireEvent.click(addButton())
    await waitFor(() => expect(onDraftChange).toHaveBeenLastCalledWith(''))
  })

  it('keeps text typed while the previous note was sending', async () => {
    let finishAdd: () => void = () => {}
    const onAdd = vi.fn(() => new Promise<void>((resolve) => (finishAdd = resolve)))
    render(form({ onAdd }))
    type('Trip')
    fireEvent.click(addButton())
    type('Next thought')
    await act(async () => finishAdd())
    expect(textbox()).toHaveValue('Next thought')
  })

  it('keeps line breaks; Return adds one and does not submit', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    render(form({ onAdd }))
    type('  Trip\n- day 1  ')
    fireEvent.keyDown(textbox(), { key: 'Enter' })
    expect(onAdd).not.toHaveBeenCalled()
    fireEvent.click(addButton())
    expect(onAdd).toHaveBeenCalledWith({ type: 'event', text: 'Trip\n- day 1' })
  })

  it.each(['metaKey', 'ctrlKey'])('%s+Return adds', async (modifier) => {
    const onAdd = vi.fn().mockResolvedValue(undefined)
    render(form({ onAdd }))
    type('Trip')
    fireEvent.keyDown(textbox(), { key: 'Enter', [modifier]: true })
    expect(onAdd).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(textbox()).toHaveValue(''))
  })

  it('⌘+Return during an IME composition does not add', () => {
    const onAdd = vi.fn()
    render(form({ onAdd }))
    type('Trip')
    fireEvent.keyDown(textbox(), { key: 'Enter', metaKey: true, isComposing: true })
    fireEvent.keyDown(textbox(), { key: 'Enter', metaKey: true, keyCode: 229 })
    expect(onAdd).not.toHaveBeenCalled()
  })

  it('enables Add note only once there is text, and ignores blank text', () => {
    const onAdd = vi.fn()
    render(form({ onAdd }))
    expect(addButton()).toBeDisabled()
    type('   ')
    expect(addButton()).toBeDisabled()
    fireEvent.submit(textbox())
    expect(onAdd).not.toHaveBeenCalled()
    type('Trip')
    expect(addButton()).toBeEnabled()
  })

  it.each([
    ['rejects', () => Promise.reject(new Error('API error: 500'))],
    [
      'throws',
      () => {
        throw new Error('boom')
      },
    ],
  ])('keeps the text and focus when adding %s', async (_, add) => {
    render(form({ onAdd: vi.fn(add) }))
    type('Trip')
    fireEvent.click(addButton())
    await waitFor(() => expect(addButton()).toBeEnabled())
    expect(textbox()).toHaveValue('Trip')
    expect(textbox()).toHaveFocus()
  })

  it('Cancel and Escape close it', () => {
    const onClose = vi.fn()
    render(form({ onClose }))
    fireEvent.keyDown(textbox(), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('Escape during an IME composition does not close it', () => {
    const onClose = vi.fn()
    render(form({ onClose }))
    fireEvent.keyDown(textbox(), { key: 'Escape', isComposing: true })
    expect(onClose).not.toHaveBeenCalled()
  })

  describe('character counter', () => {
    it('shows no counter up to 400 characters', () => {
      render(form())
      type('x'.repeat(400))
      expect(screen.queryByText('400/500')).not.toBeInTheDocument()
    })

    it('shows a counter past 400 that describes the box and is not a live region', () => {
      render(form())
      type('x'.repeat(400) + '\n')
      const counter = screen.getByText('401/500')
      expect(textbox()).toHaveAttribute('aria-describedby', counter.id)
      expect(counter).not.toHaveAttribute('aria-live')
    })
  })

  describe('kinds', () => {
    it('offers the six kinds as icon and label on events only', () => {
      const { unmount } = render(form())
      const buttons = within(screen.getByRole('group', { name: 'Kind' })).getAllByRole('button')
      expect(buttons.map((b) => b.textContent)).toEqual(KINDS)
      expect(buttons.every((b) => b.querySelector('svg[aria-hidden="true"]'))).toBe(true)
      expect(pressedKinds()).toEqual([])
      unmount()
      render(form({ type: 'learn' }))
      expect(screen.queryByRole('group', { name: 'Kind' })).toBeNull()
    })

    it('selects one kind and toggles it off', () => {
      render(form())
      fireEvent.click(kindButton('Party'))
      expect(pressedKinds()).toEqual(['Party'])
      fireEvent.click(kindButton('Party'))
      expect(pressedKinds()).toEqual([])
      fireEvent.click(kindButton('Outing'))
      fireEvent.click(kindButton('Work'))
      expect(pressedKinds()).toEqual(['Work'])
    })

    it('sends the kind and resets it after a successful add', async () => {
      const onAdd = vi.fn().mockResolvedValue(undefined)
      render(form({ onAdd }))
      fireEvent.click(kindButton('Dev'))
      type('Ship')
      fireEvent.click(addButton())
      expect(onAdd).toHaveBeenCalledWith({ type: 'event', text: 'Ship', kind: 'dev' })
      await waitFor(() => expect(pressedKinds()).toEqual([]))
    })

    it('sends no kind key without a kind', () => {
      const onAdd = vi.fn().mockResolvedValue(undefined)
      render(form({ onAdd }))
      type('x')
      fireEvent.click(addButton())
      expect(onAdd.mock.calls[0][0]).toEqual({ type: 'event', text: 'x' })
    })

    it('keeps the kind when adding fails', async () => {
      render(form({ onAdd: vi.fn().mockRejectedValue(new Error('offline')) }))
      fireEvent.click(kindButton('Outing'))
      type('x')
      fireEvent.click(addButton())
      await waitFor(() => expect(addButton()).toBeEnabled())
      expect(pressedKinds()).toEqual(['Outing'])
    })
  })
})
