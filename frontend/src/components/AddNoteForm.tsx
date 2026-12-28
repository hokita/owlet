import { useRef } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { NoteType } from '../notes'
import type { SectionAdd } from '../useSectionAdds'
import Button from './Button'
import KindPicker from './KindPicker'
import NoteTextField from './NoteTextField'

interface AddNoteFormProps {
  type: NoteType
  add: SectionAdd
  onChange: (fields: Partial<SectionAdd>) => void
  onSubmit: () => Promise<void>
  onClose: () => void
}

export default function AddNoteForm({ type, add, onChange, onSubmit, onClose }: AddNoteFormProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    await onSubmit()
    inputRef.current?.focus()
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) onClose()
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="flex flex-col gap-2">
      <NoteTextField
        label="New note"
        placeholder="Note…"
        value={add.text}
        onChange={(text) => onChange({ text })}
        inputRef={inputRef}
      />
      {type === 'event' && <KindPicker kind={add.kind} onChange={(kind) => onChange({ kind })} />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={add.sending || add.text.trim() === ''}>
          Add note
        </Button>
      </div>
    </form>
  )
}
