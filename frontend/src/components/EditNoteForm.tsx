import { useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import { MONTH_INPUT_MAX, MONTH_INPUT_MIN, parseMonthInput, toMonthInput } from '../month'
import type { YearMonth } from '../month'
import { NOTE_TYPES } from '../notes'
import type { Note, NoteKind, NoteType } from '../notes'
import Button from './Button'
import ChipGroup from './ChipGroup'
import KindPicker from './KindPicker'
import NoteTextField from './NoteTextField'

const TYPE_CHIPS = NOTE_TYPES.map((type) => ({ value: type, label: type }))

interface EditNoteFormProps {
  note: Note
  month: YearMonth
  onSave: (input: { type: NoteType; text: string; kind: NoteKind | null; month: YearMonth }) => void
  onCancel: () => void
}

export default function EditNoteForm({ note, month, onSave, onCancel }: EditNoteFormProps) {
  const [text, setText] = useState(note.text)
  const [type, setType] = useState<NoteType>(note.type)
  const [kind, setKind] = useState<NoteKind | null>(note.kind ?? null)
  const [monthInput, setMonthInput] = useState(toMonthInput(month))
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const editedMonth = parseMonthInput(monthInput)
  const canSave = text.trim() !== '' && editedMonth !== null

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!canSave || !editedMonth) return
    onSave({
      type,
      text: text.trim(),
      kind: type === 'event' ? kind : null,
      month: editedMonth,
    })
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) onCancel()
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="flex flex-col gap-2">
      <NoteTextField label="Edit note" value={text} onChange={setText} inputRef={inputRef} />
      <ChipGroup label="Type" chips={TYPE_CHIPS} selected={type} onSelect={setType} />
      {type === 'event' && <KindPicker kind={kind} onChange={setKind} />}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input
          type="month"
          aria-label="Month"
          min={MONTH_INPUT_MIN}
          max={MONTH_INPUT_MAX}
          value={monthInput}
          onChange={(e) => setMonthInput(e.target.value)}
          className="mr-auto min-h-11 rounded-lg border border-gray-300 bg-white px-2 text-base"
        />
        <Button variant="secondary" type="button" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={!canSave}>
          Save
        </Button>
      </div>
    </form>
  )
}
