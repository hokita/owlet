import { Timestamp } from 'firebase-admin/firestore'
import { z } from 'zod'
import { NOTE_TYPES } from '../domain'
import { isNoteKind } from './noteInput'
import type { Goal } from './goals'
import type { Note, NoteKind, NoteType } from './reviews'

const KIND_RENAMES: ReadonlyMap<unknown, NoteKind> = new Map([['hobby', 'personal']])

const storedNoteSchema = z.object({
  type: z.enum(NOTE_TYPES),
  text: z.string(),
  source: z.unknown().optional(),
  kind: z.unknown().optional(),
  createdAt: z.instanceof(Timestamp),
})

const storedGoalSchema = z.object({
  text: z.string(),
  source: z.unknown().optional(),
  createdAt: z.instanceof(Timestamp),
})

function issuesOf(error: z.ZodError): string {
  return error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')
}

function sourceOf(stored: unknown): 'app' | 'api' {
  return stored === 'api' ? 'api' : 'app'
}

function storedKind(type: NoteType, kind: unknown): NoteKind | undefined {
  if (type !== 'event') return undefined
  return isNoteKind(kind) ? kind : KIND_RENAMES.get(kind)
}

export function parseStoredNote(id: string, data: FirebaseFirestore.DocumentData): Note {
  const parsed = storedNoteSchema.safeParse(data)
  if (!parsed.success) throw new Error(`Malformed note ${id}: ${issuesOf(parsed.error)}`)
  const { type, text, source, createdAt } = parsed.data
  const kind = storedKind(type, parsed.data.kind)
  return {
    id,
    type,
    text,
    ...(kind && { kind }),
    source: sourceOf(source),
    createdAt: createdAt.toDate().toISOString(),
  }
}

export function parseStoredGoal(id: string, data: FirebaseFirestore.DocumentData): Goal {
  const parsed = storedGoalSchema.safeParse(data)
  if (!parsed.success) throw new Error(`Malformed goal ${id}: ${issuesOf(parsed.error)}`)
  return {
    id,
    text: parsed.data.text,
    source: sourceOf(parsed.data.source),
    createdAt: parsed.data.createdAt.toDate().toISOString(),
  }
}
