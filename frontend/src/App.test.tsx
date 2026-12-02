import { render, screen, fireEvent, act } from '@testing-library/react'
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import type { YearMonth } from './month'

const { mockOnAuthStateChanged } = vi.hoisted(() => ({
  mockOnAuthStateChanged: vi.fn(),
}))

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: mockOnAuthStateChanged,
}))
vi.mock('./firebase', () => ({ auth: {} }))
vi.mock('./pages/LoginPage', () => ({ default: () => <div>login page</div> }))
vi.mock('./pages/MonthPage', () => ({
  default: ({
    month,
    onNavigate,
  }: {
    month: YearMonth
    onNavigate: (month: YearMonth) => void
  }) => (
    <div>
      month page {month.year}-{month.month}
      <button onClick={() => onNavigate({ year: 2027, month: 1 })}>go</button>
      <input aria-label="draft" />
    </div>
  ),
}))

function signedIn() {
  mockOnAuthStateChanged.mockImplementation((_auth, callback) => {
    callback({ uid: 'u1' })
    return () => {}
  })
}

const NOV_30 = new Date('2026-11-30T12:00:00+09:00')
const DEC_02 = new Date('2026-12-02T12:00:00+09:00')

import App from './App'

describe('App', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(DEC_02)
    window.history.replaceState(null, '', '/')
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders nothing while auth state is unknown', () => {
    mockOnAuthStateChanged.mockImplementation(() => () => {})
    const { container } = render(<App />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders LoginPage when signed out', () => {
    mockOnAuthStateChanged.mockImplementation((_auth, callback) => {
      callback(null)
      return () => {}
    })
    render(<App />)
    expect(screen.getByText('login page')).toBeInTheDocument()
  })

  it('shows the current month at / and keeps the path /', () => {
    signedIn()
    render(<App />)
    expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('shows the current month for an unknown path and replaces it with /', () => {
    window.history.replaceState(null, '', '/2026/13')
    signedIn()
    render(<App />)
    expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('shows the current month when going back to / after the month changed', () => {
    vi.setSystemTime(NOV_30)
    signedIn()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'go' }))
    expect(window.location.pathname).toBe('/2027/1')
    vi.setSystemTime(DEC_02)
    act(() => {
      window.history.replaceState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('shows the month in the URL', () => {
    window.history.replaceState(null, '', '/2026/3')
    signedIn()
    render(<App />)
    expect(screen.getByText('month page 2026-3')).toBeInTheDocument()
  })

  it('pushes a history entry when navigating, and follows back/forward', () => {
    window.history.replaceState(null, '', '/2026/3')
    signedIn()
    render(<App />)
    const before = window.history.length
    fireEvent.click(screen.getByRole('button', { name: 'go' }))
    expect(window.location.pathname).toBe('/2027/1')
    expect(window.history.length).toBe(before + 1)
    expect(screen.getByText('month page 2027-1')).toBeInTheDocument()

    act(() => {
      window.history.replaceState(null, '', '/2026/3')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.getByText('month page 2026-3')).toBeInTheDocument()
  })
})
