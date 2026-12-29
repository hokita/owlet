import { render as rtlRender, screen, fireEvent, act, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import type { Mock } from 'vitest'
import MonthPage from '../pages/MonthPage'
import TestProviders from './TestProviders'

export function render(ui: ReactElement) {
  return rtlRender(ui, { wrapper: TestProviders })
}

export const november = { year: 2026, month: 11 }
export const trip = { id: 'n1', type: 'event', text: 'Trip', createdAt: '2026-11-01T00:00:00.000Z' }
export const firestore = {
  id: 'n2',
  type: 'learn',
  text: 'Firestore',
  createdAt: '2026-11-02T00:00:00.000Z',
}
export const run = { id: 'n3', type: 'event', text: 'Run', createdAt: '2026-11-03T00:00:00.000Z' }

export function section(name: string) {
  return screen.getByRole('region', { name })
}

export function sectionCount(name: string) {
  return within(section(name)).queryByTestId('section-count')?.textContent ?? null
}

export const ADD_LABELS: Record<string, string> = {
  Events: 'Add event',
  Learned: 'Add learning',
  'Next steps': 'Add next step',
}

export function openAdd(sectionName: string) {
  fireEvent.click(
    within(section(sectionName)).getByRole('button', { name: ADD_LABELS[sectionName] })
  )
}

export function addNote(text: string, sectionName = 'Events') {
  if (!within(section(sectionName)).queryByRole('textbox', { name: 'New note' }))
    openAdd(sectionName)
  fireEvent.change(screen.getByRole('textbox', { name: 'New note' }), { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Add note' }))
}

export const muse = {
  id: 'n5',
  type: 'learn',
  text: 'Muse note',
  source: 'api',
  createdAt: '2026-11-05T00:00:00.000Z',
}

export const at = (y: number, x = 100) => ({ touches: [{ clientX: x, clientY: y }] })

export function startPull(dy: number) {
  const main = screen.getByRole('main')
  fireEvent.touchStart(main, at(100))
  fireEvent.touchMove(main, at(100 + dy))
}

export function pull(dy: number) {
  startPull(dy)
  fireEvent.touchEnd(screen.getByRole('main'))
}

export function monthPageHelpers(getReview: Mock) {
  async function renderLoaded(
    notes = [trip, firestore, run],
    onNavigate = vi.fn(),
    onOpenGoals = vi.fn()
  ) {
    getReview.mockResolvedValue({ ...november, notes })
    const view = render(
      <MonthPage month={november} onNavigate={onNavigate} onOpenGoals={onOpenGoals} />
    )
    await screen.findByRole('region', { name: 'Events' })
    return view
  }

  function deferReview() {
    let resolve: (notes: unknown[]) => Promise<void> = async () => {}
    getReview.mockReturnValue(
      new Promise((r) => {
        resolve = (notes) => act(async () => r({ ...november, notes }))
      })
    )
    return { resolve: (notes: unknown[]) => resolve(notes) }
  }

  return { renderLoaded, deferReview }
}
