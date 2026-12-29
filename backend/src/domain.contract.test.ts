import { expect, it } from 'vitest'
import * as backend from './domain'
import * as frontend from '../../frontend/src/domain'

it('frontend and backend agree on every domain constant', () => {
  expect(Object.keys(frontend).sort()).toEqual(Object.keys(backend).sort())
  expect({ ...frontend }).toEqual({ ...backend })
})

it('pins the domain limits', () => {
  expect({ ...backend }).toEqual({
    NOTE_TYPES: ['event', 'learn', 'next'],
    NOTE_KINDS: ['party', 'work', 'family', 'outing', 'personal', 'dev'],
    MAX_NOTE_TEXT: 500,
    MAX_GOAL_TEXT: 200,
    MAX_GOALS_PER_YEAR: 20,
    MIN_YEAR: 2000,
    MAX_YEAR: 2100,
  })
})
