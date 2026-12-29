import { MAX_NOTE_TEXT, MAX_YEAR, MIN_YEAR, NOTE_KINDS, NOTE_TYPES } from '../domain'
import type { NoteKind, NoteType } from './reviews'

export function parseYear(rawYear: unknown): number | null {
  const year = Number(rawYear)
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) return null
  return year
}

export function parseYearMonth(
  rawYear: unknown,
  rawMonth: unknown
): { year: number; month: number } | null {
  const year = parseYear(rawYear)
  const month = Number(rawMonth)
  if (year === null) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  return { year, month }
}

function isNoteType(value: unknown): value is NoteType {
  return (NOTE_TYPES as readonly unknown[]).includes(value)
}

export function isNoteKind(value: unknown): value is NoteKind {
  return (NOTE_KINDS as readonly unknown[]).includes(value)
}

export function normalizeNoteText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .trim()
    .replace(/\n[ \t]*\n(?:[ \t]*\n)+/g, '\n\n')
}

function parseText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = normalizeNoteText(value)
  if (!text || text.length > MAX_NOTE_TEXT) return null
  return text
}

export function parseNoteInput(input: {
  type?: unknown
  text?: unknown
  kind?: unknown
}):
  | { ok: true; type: NoteType; text: string; kind?: NoteKind }
  | { ok: false; error: 'Invalid type' | 'Invalid text' | 'Invalid kind' } {
  if (!isNoteType(input.type)) return { ok: false, error: 'Invalid type' }
  const text = parseText(input.text)
  if (text === null) return { ok: false, error: 'Invalid text' }
  if (input.kind === undefined) return { ok: true, type: input.type, text }
  if (!isNoteKind(input.kind) || input.type !== 'event') return { ok: false, error: 'Invalid kind' }
  return { ok: true, type: input.type, text, kind: input.kind }
}

export interface NoteUpdate {
  type?: NoteType
  text?: string
  kind?: NoteKind | null
  moveTo?: { year: number; month: number }
}

export function parseNoteUpdate(input: {
  type?: unknown
  text?: unknown
  kind?: unknown
  moveTo?: unknown
}):
  | { ok: true; update: NoteUpdate }
  | {
      ok: false
      error:
        'Invalid type' | 'Invalid text' | 'Invalid kind' | 'Invalid month' | 'Nothing to update'
    } {
  const update: NoteUpdate = {}
  if (input.type !== undefined) {
    if (!isNoteType(input.type)) return { ok: false, error: 'Invalid type' }
    update.type = input.type
  }
  if (input.text !== undefined) {
    const text = parseText(input.text)
    if (text === null) return { ok: false, error: 'Invalid text' }
    update.text = text
  }
  if (input.kind !== undefined) {
    if (input.kind === null) {
      update.kind = null
    } else {
      const kindFitsType = update.type === undefined || update.type === 'event'
      if (!isNoteKind(input.kind) || !kindFitsType) return { ok: false, error: 'Invalid kind' }
      update.kind = input.kind
    }
  }
  if (input.moveTo !== undefined) {
    const target = input.moveTo as { year?: unknown; month?: unknown } | null
    const moveTo =
      typeof target === 'object' && target !== null
        ? parseYearMonth(target.year, target.month)
        : null
    if (moveTo === null) return { ok: false, error: 'Invalid month' }
    update.moveTo = moveTo
  }
  if (Object.keys(update).length === 0) return { ok: false, error: 'Nothing to update' }
  return { ok: true, update }
}

export function parseNoteId(id: unknown): string | null {
  if (typeof id !== 'string' || !id || id.includes('/')) return null
  return id
}
