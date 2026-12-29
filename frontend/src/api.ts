import { ApiError } from './apiError'
import { auth } from './firebase'
import type { YearMonth } from './month'
import type { Note, NoteKind, NoteType } from './notes'
import type { Goal } from './goals'

export interface Review extends YearMonth {
  notes: Note[]
}

async function send(path: string, options?: RequestInit): Promise<Response> {
  const baseUrl = import.meta.env.VITE_API_URL
  if (!baseUrl) throw new Error('VITE_API_URL is not set')
  const user = auth.currentUser
  if (!user) throw new Error('Not signed in')
  const token = await user.getIdToken()
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
  })
  if (!res.ok) throw new ApiError(res.status)
  return res
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await send(path, options)
  return res.json()
}

async function requestNoContent(path: string, options: RequestInit): Promise<void> {
  await send(path, options)
}

export interface NoteUpdate {
  type?: NoteType
  text?: string
  kind?: NoteKind | null
  moveTo?: YearMonth
}

const reviewPath = ({ year, month }: YearMonth) => `/api/reviews/${year}/${month}`

const goalsPath = (year: number) => `/api/years/${year}/goals`

const goalPath = (year: number, id: string) => `${goalsPath(year)}/${encodeURIComponent(id)}`

export const api = {
  getReview: (ym: YearMonth) => request<Review>(reviewPath(ym)),
  addNote: (ym: YearMonth, input: { type: NoteType; text: string; kind?: NoteKind }) =>
    request<Note>(`${reviewPath(ym)}/notes`, { method: 'POST', body: JSON.stringify(input) }),
  deleteNote: (ym: YearMonth, id: string) =>
    requestNoContent(`${reviewPath(ym)}/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateNote: (ym: YearMonth, id: string, update: NoteUpdate) =>
    request<Note>(`${reviewPath(ym)}/notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(update),
    }),
  getGoals: (year: number) => request<{ year: number; goals: Goal[] }>(goalsPath(year)),
  addGoal: (year: number, text: string) =>
    request<Goal>(goalsPath(year), { method: 'POST', body: JSON.stringify({ text }) }),
  updateGoal: (year: number, id: string, text: string) =>
    request<Goal>(goalPath(year, id), { method: 'PATCH', body: JSON.stringify({ text }) }),
  deleteGoal: (year: number, id: string) =>
    requestNoContent(goalPath(year, id), { method: 'DELETE' }),
}
