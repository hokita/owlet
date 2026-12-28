import { toMonthInput } from './month'
import type { YearMonth } from './month'
import type { Note, NoteKind, NoteType } from './notes'

export interface EditDraft {
  text: string
  type: NoteType
  kind: NoteKind | null
  monthInput: string
}

export function editDraftFor(note: Note, month: YearMonth): EditDraft {
  return {
    text: note.text,
    type: note.type,
    kind: note.kind ?? null,
    monthInput: toMonthInput(month),
  }
}
