import { describe, it, expect } from 'vitest'
import {
  currentMonth,
  formatMonth,
  formatMonthName,
  goalsPath,
  formatShortMonth,
  MONTH_INPUT_MAX,
  MONTH_INPUT_MIN,
  monthPath,
  parseGoalsPath,
  parseMonthInput,
  parseMonthPath,
  sameMonth,
  shiftMonth,
  toMonthInput,
} from './month'

describe('parseMonthPath', () => {
  it.each([
    ['/2026/11', { year: 2026, month: 11 }],
    ['/2026/3', { year: 2026, month: 3 }],
    ['/2026/03/', { year: 2026, month: 3 }],
  ])('parses %s', (path, expected) => {
    expect(parseMonthPath(path)).toEqual(expected)
  })

  it.each(['/', '/2026', '/2026/13', '/2026/0', '/1999/1', '/abc/1', '/2026/11/x'])(
    'returns null for %s',
    (path) => {
      expect(parseMonthPath(path)).toBeNull()
    }
  )
})

describe('monthPath', () => {
  it('builds /year/month', () => {
    expect(monthPath({ year: 2026, month: 3 })).toBe('/2026/3')
  })
})

describe('shiftMonth', () => {
  it('moves within a year', () => {
    expect(shiftMonth({ year: 2026, month: 5 }, 1)).toEqual({ year: 2026, month: 6 })
  })

  it('rolls over to the next year', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
  })

  it('rolls back to the previous year', () => {
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 })
  })
})

describe('formatMonth', () => {
  it('formats as an English month and year', () => {
    expect(formatMonth({ year: 2026, month: 11 })).toBe('November 2026')
  })
})

describe('currentMonth', () => {
  it('uses the local date', () => {
    expect(currentMonth(new Date(2026, 0, 31))).toEqual({ year: 2026, month: 1 })
  })
})

describe('toMonthInput', () => {
  it('formats as YYYY-MM with a zero-padded month', () => {
    expect(toMonthInput({ year: 2001, month: 9 })).toBe('2001-09')
    expect(toMonthInput({ year: 2026, month: 11 })).toBe('2026-11')
  })
})

describe('parseMonthInput', () => {
  it('parses YYYY-MM', () => {
    expect(parseMonthInput('2001-09')).toEqual({ year: 2001, month: 9 })
  })

  it.each(['', '1999-12', '2101-01', '2026-13', '2026-9'])('rejects %j', (value) => {
    expect(parseMonthInput(value)).toBeNull()
  })
})

describe('formatShortMonth', () => {
  it('formats as a short month and year', () => {
    expect(formatShortMonth({ year: 2001, month: 9 })).toBe('Sep 2001')
  })
})

describe('MONTH_INPUT bounds', () => {
  it('match the accepted range', () => {
    expect(MONTH_INPUT_MIN).toBe('2000-01')
    expect(MONTH_INPUT_MAX).toBe('2100-12')
  })
})

describe('sameMonth', () => {
  it('compares year and month', () => {
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 12 })).toBe(true)
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2026, month: 11 })).toBe(false)
    expect(sameMonth({ year: 2026, month: 12 }, { year: 2025, month: 12 })).toBe(false)
  })
})

describe('parseGoalsPath', () => {
  it.each([
    ['/2026/goals', 2026],
    ['/2026/goals/', 2026],
    ['/2100/goals', 2100],
  ])('parses %s', (path, expected) => {
    expect(parseGoalsPath(path)).toBe(expected)
  })

  it.each(['/', '/2026', '/2026/12', '/1999/goals', '/2101/goals', '/2026/goals/x', '/26/goals'])(
    'returns null for %s',
    (path) => {
      expect(parseGoalsPath(path)).toBeNull()
    }
  )
})

describe('goalsPath', () => {
  it('builds /YYYY/goals', () => {
    expect(goalsPath(2026)).toBe('/2026/goals')
  })
})

describe('formatMonthName', () => {
  it('names the month without the year', () => {
    expect(formatMonthName({ year: 2026, month: 12 })).toBe('December')
  })
})
