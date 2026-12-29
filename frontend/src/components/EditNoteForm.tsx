import { useRef } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
import type { EditDraft } from '../editDraft'
import { MONTH_INPUT_MAX, MONTH_INPUT_MIN, parseMonthInput } from '../month'
import type { YearMonth } from '../month'
import { NOTE_TYPES } from '../domain'
import type { NoteKind, NoteType } from '../notes'
import Button from './Button'
import ChipGroup from './ChipGroup'
import KindPicker from './KindPicker'
import NoteTextField from './NoteTextField'

const TYPE_CHIPS = NOTE_TYPES.map((type) => ({ value: type, label: type }))

interface EditNoteFormProps {
  draft: EditDraft
  onDraftChange: (draft: EditDraft) => void
  onSave: (input: { type: NoteType; text: string; kind: NoteKind | null; month: YearMonth }) => void
  onCancel: () => void
}

export default function EditNoteForm({
  draft,
  onDraftChange,
  onSave,
  onCancel,
}: EditNoteFormProps) {
  const { text, type, kind, monthInput } = draft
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

  function change(fields: Partial<EditDraft>) {
    onDraftChange({ ...draft, ...fields })
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing) onCancel()
  }

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} className="flex flex-col gap-2">
      <NoteTextField
        label="Edit note"
        value={text}
        onChange={(next) => change({ text: next })}
        inputRef={inputRef}
      />
      <ChipGroup
        label="Type"
        chips={TYPE_CHIPS}
        selected={type}
        onSelect={(next) => change({ type: next })}
      />
      {type === 'event' && <KindPicker kind={kind} onChange={(next) => change({ kind: next })} />}
      <input
        type="month"
        aria-label="Month"
        min={MONTH_INPUT_MIN}
        max={MONTH_INPUT_MAX}
        value={monthInput}
        onChange={(e) => change({ monthInput: e.target.value })}
        className="min-h-11 self-start rounded-lg border border-gray-300 bg-white px-2 text-base"
      />
      <div className="flex justify-end gap-2">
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
