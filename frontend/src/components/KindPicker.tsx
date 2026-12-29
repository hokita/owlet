import { NOTE_KINDS } from '../domain'
import { KINDS } from '../notes'
import type { NoteKind } from '../notes'
import { KIND_ICONS } from './kindIcons'
import ChipGroup from './ChipGroup'

const KIND_CHIPS = NOTE_KINDS.map((kind) => ({
  value: kind,
  label: KINDS[kind].label,
  icon: KIND_ICONS[kind],
}))

interface KindPickerProps {
  kind: NoteKind | null
  onChange: (kind: NoteKind | null) => void
}

export default function KindPicker({ kind, onChange }: KindPickerProps) {
  return (
    <ChipGroup
      label="Kind"
      chips={KIND_CHIPS}
      selected={kind}
      onSelect={(value) => onChange(value === kind ? null : value)}
    />
  )
}
