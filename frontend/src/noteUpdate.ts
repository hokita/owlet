import type { NoteUpdate } from './api'
import type { YearMonth } from './month'
import type { Note, NoteKind, NoteType } from './notes'

export interface NoteEdit {
  type: NoteType
  text: string
  kind: NoteKind | null
  month: YearMonth
}

export function isSameMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year === b.year && a.month === b.month
}

export function buildNoteUpdate(
  editing: Note,
  input: NoteEdit,
  month: YearMonth
): NoteUpdate | null {
  const update: NoteUpdate = {}
  if (input.type !== editing.type) update.type = input.type
  if (input.text !== editing.text) update.text = input.text
  if (input.kind !== (editing.kind ?? null)) update.kind = input.kind
  if (!isSameMonth(input.month, month)) update.moveTo = input.month
  return Object.keys(update).length === 0 ? null : update
}
