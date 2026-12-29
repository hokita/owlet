import { MAX_GOAL_TEXT } from '../domain'
import { normalizeNoteText, parseNoteId } from './noteInput'

export const parseGoalId = parseNoteId

export function parseGoalText(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = normalizeNoteText(value)
  if (!text || text.length > MAX_GOAL_TEXT) return null
  return text
}

export function parseGoalUpdate(input: {
  text?: unknown
}): { ok: true; text: string } | { ok: false; error: 'Invalid text' | 'Nothing to update' } {
  if (input.text === undefined) return { ok: false, error: 'Nothing to update' }
  const text = parseGoalText(input.text)
  if (text === null) return { ok: false, error: 'Invalid text' }
  return { ok: true, text }
}

export function goalKey(text: string): string {
  return normalizeNoteText(text).toLocaleLowerCase('en')
}
