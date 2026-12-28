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
    onOpenGoals,
  }: {
    month: YearMonth
    onNavigate: (month: YearMonth) => void
    onOpenGoals: () => void
  }) => (
    <div>
      month page {month.year}-{month.month}
      <button onClick={() => onNavigate({ year: 2027, month: 1 })}>go</button>
      <button onClick={onOpenGoals}>goals</button>
      <input aria-label="draft" />
    </div>
  ),
}))
vi.mock('./pages/GoalsPage', () => ({
  default: ({
    year,
    from,
    onOpenMonth,
    onOpenGoals,
  }: {
    year: number
    from: YearMonth
    onOpenMonth: () => void
    onOpenGoals: (year: number) => void
  }) => (
    <div>
      goals page {year} from {from.year}-{from.month}
      <button onClick={onOpenMonth}>month</button>
      <button onClick={() => onOpenGoals(year + 1)}>next year</button>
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
const DEC_31 = new Date('2026-12-31T12:00:00+09:00')

function setVisibility(value: 'visible' | 'hidden') {
  act(() => {
    Object.defineProperty(document, 'visibilityState', { value, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
}

import App from './App'

describe('App', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(DEC_02)
    window.history.replaceState(null, '', '/')
  })

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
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

  it('moves / to the new month when the app comes back after the month changed', () => {
    vi.setSystemTime(NOV_30)
    signedIn()
    render(<App />)
    expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
    vi.setSystemTime(DEC_02)
    setVisibility('hidden')
    setVisibility('visible')
    expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it("doesn't change the month while the page stays hidden", () => {
    vi.setSystemTime(NOV_30)
    signedIn()
    render(<App />)
    vi.setSystemTime(DEC_02)
    setVisibility('hidden')
    expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
  })

  it('keeps a /YYYY/MM month fixed when the app comes back in a new month', () => {
    vi.setSystemTime(NOV_30)
    window.history.replaceState(null, '', '/2026/11')
    signedIn()
    render(<App />)
    vi.setSystemTime(DEC_02)
    setVisibility('hidden')
    setVisibility('visible')
    expect(screen.getByText('month page 2026-11')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/2026/11')
  })

  it("doesn't remount the month page on return within the same month", () => {
    signedIn()
    render(<App />)
    fireEvent.change(screen.getByLabelText('draft'), { target: { value: 'unsent' } })
    vi.setSystemTime(DEC_31)
    setVisibility('hidden')
    setVisibility('visible')
    expect(screen.getByLabelText('draft')).toHaveValue('unsent')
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
  describe('goals tab', () => {
    function popTo(path: string) {
      act(() => {
        window.history.replaceState(null, '', path)
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
    }

    it('opens the goals of the year in the URL, from the current month', () => {
      window.history.replaceState(null, '', '/2026/goals')
      signedIn()
      render(<App />)
      expect(screen.getByText('goals page 2026 from 2026-12')).toBeInTheDocument()
      expect(window.location.pathname).toBe('/2026/goals')
    })

    it('shows the current month for a goals path out of range', () => {
      window.history.replaceState(null, '', '/1999/goals')
      signedIn()
      render(<App />)
      expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
      expect(window.location.pathname).toBe('/')
    })

    it("pushes /YYYY/goals for the month's year, and the month tab returns to that month", () => {
      window.history.replaceState(null, '', '/2026/3')
      signedIn()
      render(<App />)
      const before = window.history.length
      fireEvent.click(screen.getByRole('button', { name: 'goals' }))
      expect(window.location.pathname).toBe('/2026/goals')
      expect(window.history.length).toBe(before + 1)
      expect(screen.getByText('goals page 2026 from 2026-3')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'month' }))
      expect(window.location.pathname).toBe('/2026/3')
      expect(screen.getByText('month page 2026-3')).toBeInTheDocument()
    })

    it('returns to / from the goals tab when the month was the current one', () => {
      signedIn()
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'goals' }))
      expect(window.location.pathname).toBe('/2026/goals')
      fireEvent.click(screen.getByRole('button', { name: 'month' }))
      expect(window.location.pathname).toBe('/')
      expect(screen.getByText('month page 2026-12')).toBeInTheDocument()
    })

    it('moves to another year and keeps the month it came from', () => {
      window.history.replaceState(null, '', '/2026/3')
      signedIn()
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'goals' }))
      fireEvent.click(screen.getByRole('button', { name: 'next year' }))
      expect(window.location.pathname).toBe('/2027/goals')
      expect(screen.getByText('goals page 2027 from 2026-3')).toBeInTheDocument()
    })

    it('follows back and forward between the month and goals tabs', () => {
      window.history.replaceState(null, '', '/2026/3')
      signedIn()
      render(<App />)
      fireEvent.click(screen.getByRole('button', { name: 'goals' }))
      popTo('/2026/3')
      expect(screen.getByText('month page 2026-3')).toBeInTheDocument()
      popTo('/2026/goals')
      expect(screen.getByText('goals page 2026 from 2026-3')).toBeInTheDocument()
      expect(window.location.pathname).toBe('/2026/goals')
    })
  })
})
