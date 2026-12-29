import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import type { NoteUpdate } from './noteInput'
import { parseStoredNote } from './storedDocs'
import type { NOTE_KINDS, NOTE_TYPES } from '../domain'

export type NoteType = (typeof NOTE_TYPES)[number]

export type NoteKind = (typeof NOTE_KINDS)[number]

export type NoteSource = 'app' | 'api'

export interface Note {
  id: string
  type: NoteType
  text: string
  kind?: NoteKind
  source: NoteSource
  createdAt: string
}

function reviewRef(year: number, month: number) {
  const id = `${year}-${String(month).padStart(2, '0')}`
  return getFirestore().collection('reviews').doc(id)
}

export type UpdateNoteResult =
  | { status: 'updated'; year: number; month: number; note: Note }
  | { status: 'not-found' }
  | { status: 'kind-needs-event' }

export async function listNotes(year: number, month: number): Promise<Note[]> {
  const snap = await reviewRef(year, month).collection('notes').orderBy('createdAt', 'asc').get()
  return snap.docs.map((doc) => parseStoredNote(doc.id, doc.data()))
}

export async function addNote(
  year: number,
  month: number,
  input: { type: NoteType; text: string; source: NoteSource; kind?: NoteKind }
): Promise<Note> {
  const review = reviewRef(year, month)
  const noteRef = review.collection('notes').doc()
  const createdAt = Timestamp.now()
  const batch = getFirestore().batch()
  batch.set(review, { year, month, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
  batch.set(noteRef, {
    type: input.type,
    text: input.text,
    source: input.source,
    createdAt,
    ...(input.kind && { kind: input.kind }),
  })
  await batch.commit()
  return { id: noteRef.id, ...input, createdAt: createdAt.toDate().toISOString() }
}

const FIRESTORE_NOT_FOUND = 5

function isFirestoreNotFound(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'code' in err && err.code === FIRESTORE_NOT_FOUND
  )
}

export type DeleteNoteResult = 'deleted' | 'not-found'

export async function deleteNote(
  year: number,
  month: number,
  id: string
): Promise<DeleteNoteResult> {
  try {
    await reviewRef(year, month).collection('notes').doc(id).delete({ exists: true })
    return 'deleted'
  } catch (err) {
    if (isFirestoreNotFound(err)) return 'not-found'
    throw err
  }
}

export async function updateNote(
  year: number,
  month: number,
  id: string,
  update: NoteUpdate
): Promise<UpdateNoteResult> {
  const db = getFirestore()
  const noteRef = reviewRef(year, month).collection('notes').doc(id)
  const fields: { type?: NoteType; text?: string } = {}
  if (update.type !== undefined) fields.type = update.type
  if (update.text !== undefined) fields.text = update.text
  const moveTo =
    update.moveTo && (update.moveTo.year !== year || update.moveTo.month !== month)
      ? update.moveTo
      : undefined

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(noteRef)
    const stored = snap.data()
    if (stored === undefined) return { status: 'not-found' }
    const current = parseStoredNote(id, stored)
    const type: NoteType = fields.type ?? current.type
    if (type !== 'event' && update.kind) return { status: 'kind-needs-event' }
    const kind = type === 'event' ? (update.kind === undefined ? current.kind : update.kind) : null
    const kindValue = kind ?? undefined

    if (!moveTo) {
      const changes: Record<string, unknown> = { ...fields }
      if (kindValue !== stored.kind) changes.kind = kindValue ?? FieldValue.delete()
      if (Object.keys(changes).length > 0) tx.update(noteRef, changes)
      const note = parseStoredNote(id, { ...stored, ...fields, kind: kindValue })
      return { status: 'updated', year, month, note }
    }

    const target = reviewRef(moveTo.year, moveTo.month)
    const moved = {
      type,
      text: fields.text ?? current.text,
      source: current.source,
      createdAt: stored.createdAt,
      ...(kindValue && { kind: kindValue }),
    }
    tx.delete(noteRef)
    tx.set(
      target,
      { year: moveTo.year, month: moveTo.month, updatedAt: FieldValue.serverTimestamp() },
      { merge: true }
    )
    tx.create(target.collection('notes').doc(id), moved)
    return {
      status: 'updated',
      year: moveTo.year,
      month: moveTo.month,
      note: parseStoredNote(id, moved),
    }
  })
}
