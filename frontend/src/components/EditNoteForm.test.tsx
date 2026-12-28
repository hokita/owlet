import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import EditNoteForm from './EditNoteForm'
import { editDraftFor } from '../editDraft'
import type { Note } from '../notes'

const NOV_2026 = { year: 2026, month: 11 }
const trip: Note = {
  id: 'n1',
  type: 'learn',
  text: 'Trip',
  source: 'app',
  createdAt: '2026-11-01T00:00:00Z',
}
const dinner: Note = { ...trip, id: 'n2', type: 'event', text: 'Dinner', kind: 'family' }

type FormProps = Partial<ComponentProps<typeof EditNoteForm>> & { note?: Note }

function Harness({ note = trip, ...props }: FormProps) {
  const [draft, setDraft] = useState(() => editDraftFor(note, NOV_2026))
  return (
    <EditNoteForm
      onSave={vi.fn()}
      onCancel={vi.fn()}
      {...props}
      draft={draft}
      onDraftChange={setDraft}
    />
  )
}

function form(props: FormProps = {}) {
  return <Harness {...props} />
}

const textbox = () => screen.getByRole('textbox', { name: 'Edit note' })
const monthInput = () => screen.getByLabelText('Month')
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }))
const kindButton = (name: string) => screen.getByRole('button', { name })

describe('EditNoteForm', () => {
  it('opens focused on the note, its type and its month', () => {
    render(form({ note: { ...trip, text: 'a\nb' } }))
    expect(textbox()).toHaveFocus()
    expect(textbox().tagName).toBe('TEXTAREA')
    expect(textbox()).toHaveValue('a\nb')
    expect(textbox()).toHaveClass('min-h-11')
    expect(screen.getByRole('button', { name: 'learn' })).toHaveAttribute('aria-pressed', 'true')
    expect(monthInput()).toHaveValue('2026-11')
    expect(monthInput()).toHaveAttribute('min', '2000-01')
    expect(monthInput()).toHaveAttribute('max', '2100-12')
  })

  it('Save sends the trimmed text, type and month', () => {
    const onSave = vi.fn()
    render(form({ onSave }))
    fireEvent.change(textbox(), { target: { value: ' Trip! ' } })
    fireEvent.click(screen.getByRole('button', { name: 'next' }))
    fireEvent.change(monthInput(), { target: { value: '2026-12' } })
    save()
    expect(onSave).toHaveBeenCalledWith({
      type: 'next',
      text: 'Trip!',
      kind: null,
      month: { year: 2026, month: 12 },
    })
  })

  it('⌘+Return saves; Return adds a line break', () => {
    const onSave = vi.fn()
    render(form({ onSave }))
    fireEvent.keyDown(textbox(), { key: 'Enter' })
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.keyDown(textbox(), { key: 'Enter', metaKey: true })
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('shows the counter past 400 characters', () => {
    render(form())
    fireEvent.change(textbox(), { target: { value: 'y'.repeat(450) } })
    expect(screen.getByText('450/500')).toBeInTheDocument()
  })

  it('Escape and Cancel cancel, but not during an IME composition', () => {
    const onSave = vi.fn()
    const onCancel = vi.fn()
    render(form({ onSave, onCancel }))
    fireEvent.keyDown(textbox(), { key: 'Escape', isComposing: true })
    expect(onCancel).not.toHaveBeenCalled()
    fireEvent.keyDown(textbox(), { key: 'Escape' })
    expect(onCancel).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(2)
    expect(onSave).not.toHaveBeenCalled()
  })

  it("can't save empty text or a cleared month", () => {
    const onSave = vi.fn()
    render(form({ onSave }))
    fireEvent.change(textbox(), { target: { value: '   ' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.submit(textbox())
    fireEvent.change(textbox(), { target: { value: 'Trip' } })
    fireEvent.change(monthInput(), { target: { value: '' } })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.submit(textbox())
    expect(onSave).not.toHaveBeenCalled()
  })

  describe('kinds', () => {
    it("loads an event's kind and clears it", () => {
      const onSave = vi.fn()
      render(form({ note: dinner, onSave }))
      expect(kindButton('Family')).toHaveAttribute('aria-pressed', 'true')
      fireEvent.click(kindButton('Family'))
      save()
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ kind: null }))
    })

    it("changes an event's kind", () => {
      const onSave = vi.fn()
      render(form({ note: dinner, onSave }))
      fireEvent.click(kindButton('Work'))
      save()
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ kind: 'work' }))
    })

    it('shows no kinds for a learn note and saves kind null', () => {
      const onSave = vi.fn()
      render(form({ onSave }))
      expect(screen.queryByRole('group', { name: 'Kind' })).toBeNull()
      save()
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ kind: null }))
    })

    it('saves kind null when the type changes to next', () => {
      const onSave = vi.fn()
      render(form({ note: { ...dinner, kind: 'party' }, onSave }))
      fireEvent.click(screen.getByRole('button', { name: 'next' }))
      save()
      expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ type: 'next', kind: null }))
    })
  })
})
