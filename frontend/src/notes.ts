export const NOTE_TYPES = ['event', 'learn', 'next'] as const
export type NoteType = (typeof NOTE_TYPES)[number]

export const NOTE_KINDS = ['party', 'work', 'family', 'outing', 'personal', 'dev'] as const
export type NoteKind = (typeof NOTE_KINDS)[number]

export const KINDS: Record<NoteKind, { label: string; emoji: string }> = {
  party: { label: 'Party', emoji: '🍻' },
  work: { label: 'Work', emoji: '💼' },
  family: { label: 'Family', emoji: '👨‍👩‍👧' },
  outing: { label: 'Outing', emoji: '🎡' },
  personal: { label: 'Personal', emoji: '🎨' },
  dev: { label: 'Dev', emoji: '💻' },
}

export type NoteSource = 'app' | 'api'

export interface Note {
  id: string
  type: NoteType
  text: string
  kind?: NoteKind
  source: NoteSource
  createdAt: string
}

export function mergeNotes(current: Note[], incoming: Note[]): Note[] {
  const byId = new Map(current.map((n) => [n.id, n]))
  for (const note of incoming) byId.set(note.id, note)
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export function applyRefresh(
  current: Note[],
  server: Note[],
  local: {
    added: ReadonlySet<string>
    deleted: ReadonlySet<string>
    edited: ReadonlySet<string>
  }
): Note[] {
  return mergeNotes(
    server.filter((n) => !local.deleted.has(n.id)),
    current.filter(
      (n) => !local.deleted.has(n.id) && (local.added.has(n.id) || local.edited.has(n.id))
    )
  )
}

export function replaceNote(notes: Note[], note: Note): Note[] {
  return notes.map((n) => (n.id === note.id ? note : n))
}

export function applyUpdate(
  note: Note,
  update: { type?: NoteType; text?: string; kind?: NoteKind | null }
): Note {
  const type = update.type ?? note.type
  const kind = type === 'event' ? (update.kind === undefined ? note.kind : update.kind) : null
  return {
    id: note.id,
    type,
    text: update.text ?? note.text,
    ...(kind && { kind }),
    source: note.source,
    createdAt: note.createdAt,
  }
}
