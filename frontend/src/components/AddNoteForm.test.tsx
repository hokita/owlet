import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AddNoteForm from './AddNoteForm'
import type { SectionAdd } from '../useSectionAdds'

type FormProps = Partial<ComponentProps<typeof AddNoteForm>> & { initial?: Partial<SectionAdd> }

function Harness({ initial, onChange, ...props }: FormProps) {
  const [add, setAdd] = useState<SectionAdd>({ text: '', kind: null, sending: false, ...initial })
  return (
    <AddNoteForm
      type="event"
      onSubmit={vi.fn().mockResolvedValue(undefined)}
      onClose={vi.fn()}
      {...props}
      add={add}
      onChange={(fields) => {
        setAdd((current) => ({ ...current, ...fields }))
        onChange?.(fields)
      }}
    />
  )
}

function form(props: FormProps = {}) {
  return <Harness {...props} />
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
  it('opens focused on a one-line note box', () => {
    render(form())
    expect(textbox()).toHaveFocus()
    expect(textbox().tagName).toBe('TEXTAREA')
    expect(textbox()).toHaveAttribute('rows', '1')
    expect(textbox()).toHaveAttribute('maxlength', '500')
    expect(textbox()).toHaveAttribute('enterkeyhint', 'enter')
    expect(textbox()).toHaveAttribute('placeholder', 'Note…')
    expect(textbox()).toHaveClass('min-h-11', 'text-base')
  })

  it('shows the text and kind it is given and reports changes', () => {
    const onChange = vi.fn()
    render(form({ initial: { text: 'half typed', kind: 'work' }, onChange }))
    expect(textbox()).toHaveValue('half typed')
    expect(pressedKinds()).toEqual(['Work'])
    type('half typed more')
    expect(onChange).toHaveBeenLastCalledWith({ text: 'half typed more' })
    fireEvent.click(kindButton('Outing'))
    expect(onChange).toHaveBeenLastCalledWith({ kind: 'outing' })
  })

  it('Add note submits and keeps focus in the box', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(form({ onSubmit }))
    type('Trip')
    addButton().focus()
    fireEvent.click(addButton())
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(textbox()).toHaveFocus())
  })

  it('Return adds a line break and does not submit', () => {
    const onSubmit = vi.fn()
    render(form({ onSubmit }))
    type('Trip')
    fireEvent.keyDown(textbox(), { key: 'Enter' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it.each(['metaKey', 'ctrlKey'])('%s+Return submits', (modifier) => {
    const onSubmit = vi.fn().mockResolvedValue(undefined)
    render(form({ onSubmit }))
    type('Trip')
    fireEvent.keyDown(textbox(), { key: 'Enter', [modifier]: true })
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('⌘+Return during an IME composition does not submit', () => {
    const onSubmit = vi.fn()
    render(form({ onSubmit }))
    type('Trip')
    fireEvent.keyDown(textbox(), { key: 'Enter', metaKey: true, isComposing: true })
    fireEvent.keyDown(textbox(), { key: 'Enter', metaKey: true, keyCode: 229 })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('enables Add note only with text and while nothing is sending', () => {
    const { unmount } = render(form())
    expect(addButton()).toBeDisabled()
    type('   ')
    expect(addButton()).toBeDisabled()
    type('Trip')
    expect(addButton()).toBeEnabled()
    unmount()
    render(form({ initial: { text: 'Trip', sending: true } }))
    expect(addButton()).toBeDisabled()
  })

  it('Cancel and Escape close it, but not Escape during an IME composition', () => {
    const onClose = vi.fn()
    render(form({ onClose }))
    fireEvent.keyDown(textbox(), { key: 'Escape', isComposing: true })
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.keyDown(textbox(), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalledTimes(2)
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
  })
})
