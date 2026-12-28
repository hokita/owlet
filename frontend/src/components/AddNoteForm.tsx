import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { NoteKind, NoteType } from '../notes'
import Button from './Button'
import KindPicker from './KindPicker'
import NoteTextField from './NoteTextField'

interface AddNoteFormProps {
  type: NoteType
  initialText: string
  onDraftChange: (text: string) => void
  onAdd: (input: { type: NoteType; text: string; kind?: NoteKind }) => Promise<void>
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
  initialText,
  onDraftChange,
  onAdd,
  onClose,
}: AddNoteFormProps) {
  const [text, setText] = useState(initialText)
  const [kind, setKind] = useState<NoteKind | null>(null)
  const [sending, setSending] = useState(false)
  const latestText = useRef(initialText)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  function changeText(next: string) {
    latestText.current = next
    setText(next)
    onDraftChange(next)
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const draft = text
    const trimmed = draft.trim()
    if (!trimmed || sending) return
    setSending(true)
    const input = type === 'event' && kind ? { type, text: trimmed, kind } : { type, text: trimmed }
    const added = await attempt(() => onAdd(input))
    if (added) {
      if (latestText.current === draft) changeText('')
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
        onChange={changeText}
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
