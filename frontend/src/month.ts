import { MAX_YEAR, MIN_YEAR } from './domain'

export interface YearMonth {
  year: number
  month: number
}

export const MONTH_INPUT_MIN = `${MIN_YEAR}-01`
export const MONTH_INPUT_MAX = `${MAX_YEAR}-12`

function isSupportedYear(year: number): boolean {
  return year >= MIN_YEAR && year <= MAX_YEAR
}

export function parseGoalsPath(pathname: string): number | null {
  const match = /^\/(\d{4})\/goals\/?$/.exec(pathname)
  if (!match) return null
  const year = Number(match[1])
  return isSupportedYear(year) ? year : null
}

export function goalsPath(year: number): string {
  return `/${year}/goals`
}

export function parseMonthPath(pathname: string): YearMonth | null {
  const match = /^\/(\d{4})\/(\d{1,2})\/?$/.exec(pathname)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!isSupportedYear(year) || month < 1 || month > 12) return null
  return { year, month }
}

export function toMonthInput({ year, month }: YearMonth): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function parseMonthInput(value: string): YearMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  if (!isSupportedYear(year) || month < 1 || month > 12) return null
  return { year, month }
}

export function monthPath({ year, month }: YearMonth): string {
  return `/${year}/${month}`
}

export function shiftMonth({ year, month }: YearMonth, delta: number): YearMonth {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export function formatMonth({ year, month }: YearMonth): string {
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  })
}

export function formatMonthName({ year, month }: YearMonth): string {
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long' })
}

export function formatShortMonth({ year, month }: YearMonth): string {
  return new Date(year, month - 1, 1).toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  })
}

export function currentMonth(now: Date = new Date()): YearMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

export function sameMonth(a: YearMonth, b: YearMonth): boolean {
  return a.year === b.year && a.month === b.month
}
