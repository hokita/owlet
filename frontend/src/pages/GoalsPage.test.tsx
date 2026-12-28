import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi } = vi.hoisted(() => ({
  mockApi: { getGoals: vi.fn(), addGoal: vi.fn(), updateGoal: vi.fn(), deleteGoal: vi.fn() },
}))
vi.mock('../api', () => ({ api: mockApi }))

import GoalsPage from './GoalsPage'
import GoalsProvider from '../GoalsProvider'
import type { YearMonth } from '../month'

const december = { year: 2026, month: 12 }
const goal = {
  id: 'g1',
  text: 'Run a half marathon',
  source: 'app',
  createdAt: '2026-01-01T00:00:00.000Z',
}

async function renderGoals(year = 2026, from: YearMonth = december) {
  const onOpenMonth = vi.fn()
  const onOpenGoals = vi.fn()
  render(
    <GoalsPage year={year} from={from} onOpenMonth={onOpenMonth} onOpenGoals={onOpenGoals} />,
    { wrapper: GoalsProvider }
  )
  await screen.findByRole('region', { name: `${year} goals` })
  return { onOpenMonth, onOpenGoals }
}

function tabs() {
  return screen.getByRole('navigation', { name: 'Month and goals' })
}

function pull(dy: number) {
  const main = screen.getByRole('main')
  fireEvent.touchStart(main, { touches: [{ clientX: 100, clientY: 100 }] })
  fireEvent.touchMove(main, { touches: [{ clientX: 100, clientY: 100 + dy }] })
  fireEvent.touchEnd(main)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getGoals.mockImplementation(async (year: number) => ({ year, goals: [goal] }))
})

describe('GoalsPage', () => {
  it('names the year in the header and lists its goals', async () => {
    await renderGoals()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^2026$/)
    expect(await screen.findByText('Run a half marathon')).toBeInTheDocument()
    expect(mockApi.getGoals).toHaveBeenCalledWith(2026)
  })

  it('goes to the previous and next year', async () => {
    const { onOpenGoals } = await renderGoals()
    fireEvent.click(screen.getByRole('button', { name: 'Previous year' }))
    expect(onOpenGoals).toHaveBeenLastCalledWith(2025)
    fireEvent.click(screen.getByRole('button', { name: 'Next year' }))
    expect(onOpenGoals).toHaveBeenLastCalledWith(2027)
  })

  it('shows the goals tab as current and links back to the month it came from', async () => {
    const { onOpenMonth } = await renderGoals()
    expect(within(tabs()).getByRole('link', { name: '2026 goals' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    const month = within(tabs()).getByRole('link', { name: 'December' })
    expect(month).toHaveAttribute('href', '/2026/12')
    fireEvent.click(month)
    expect(onOpenMonth).toHaveBeenCalledTimes(1)
  })

  it('names the year on the month tab when it differs from the goals year', async () => {
    await renderGoals(2027, { year: 2026, month: 3 })
    expect(within(tabs()).getByRole('link', { name: 'March 2026' })).toBeInTheDocument()
  })

  it('from a December month offers planning next year', async () => {
    const { onOpenGoals } = await renderGoals()
    fireEvent.click(screen.getByRole('button', { name: 'Plan 2027 goals' }))
    expect(onOpenGoals).toHaveBeenCalledWith(2027)
  })

  it.each([
    { year: 2026, from: { year: 2026, month: 11 } },
    { year: 2027, from: december },
  ])(
    'has no planning button for $year goals from $from.year-$from.month',
    async ({ year, from }) => {
      await renderGoals(year, from)
      expect(screen.queryByRole('button', { name: /^Plan .* goals/ })).toBeNull()
    }
  )

  it('a pull to refresh reloads the goals', async () => {
    await renderGoals()
    await waitFor(() => expect(mockApi.getGoals).toHaveBeenCalledTimes(1))
    mockApi.getGoals.mockResolvedValue({
      year: 2026,
      goals: [goal, { ...goal, id: 'g2', text: 'Read 24 books' }],
    })
    pull(200)
    expect(await screen.findByText('Read 24 books')).toBeInTheDocument()
    expect(mockApi.getGoals).toHaveBeenCalledTimes(2)
  })
})
