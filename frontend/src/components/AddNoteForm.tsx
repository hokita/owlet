import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { NoteKind, NoteType } from '../notes'
import Button from './Button'
import KindPicker from './KindPicker'
import NoteTextField from './NoteTextField'

interface AddNoteFormProps {
  type: NoteType
  text: string
  onTextChange: (text: string) => void
  onAdd: (input: { type: NoteType; text: string; kind?: NoteKind }) => Promise<void>
  onAdded: (submittedText: string) => void
  onClose: () => void
}

async function attempt(add: () => Promise<void>): Promise<boolean> {
  try {
    await add()
    return true
  } catch {
    return false
  }
}

export default function AddNoteForm({
  type,
  text,
  onTextChange,
  onAdd,
  onAdded,
  onClose,
}: AddNoteFormProps) {
  const [kind, setKind] = useState<NoteKind | null>(null)
  const [sending, setSending] = useState(false)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const draft = text
    const trimmed = draft.trim()
    if (!trimmed || sending) return
    setSending(true)
    const input = type === 'event' && kind ? { type, text: trimmed, kind } : { type, text: trimmed }
    const added = await attempt(() => onAdd(input))
    if (added) {
      onAdded(draft)
      setKind(null)
    }
    setSending(false)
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
        value={text}
        onChange={onTextChange}
        inputRef={inputRef}
      />
      {type === 'event' && <KindPicker kind={kind} onChange={setKind} />}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={sending || text.trim() === ''}>
          Add note
        </Button>
      </div>
    </form>
  )
}
