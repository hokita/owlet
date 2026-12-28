import { describe, expect, it } from 'vitest'
import { describeGoalSources, describeNoteSources } from './noteSources'

const app = { source: 'app' as const }
const api = { source: 'api' as const }

describe('describeNoteSources', () => {
  it.each([
    ['no notes', [], null, false],
    ['all from the agent', [api, api, api], '3 notes this month, all added by your agent', false],
    ['one note, from the agent', [api], '1 note this month, added by your agent', false],
    ['none from the agent', [app, app], '2 notes this month', false],
    ['one note, from the app', [app], '1 note this month', false],
    ['mixed', [api, app, api], '3 notes this month, 2 added by your agent', true],
  ])('%s', (_, notes, line, perRow) => {
    expect(describeNoteSources(notes)).toEqual({ line, perRow })
  })
})

describe('describeGoalSources', () => {
  it.each([
    ['no goals', [], null, false],
    ['all from the agent', [api, api, api], 'All 3 added by your agent', false],
    ['one goal, from the agent', [api], 'Added by your agent', false],
    ['none from the agent', [app, app], null, false],
    ['mixed', [api, app], null, true],
  ])('%s', (_, goals, line, perRow) => {
    expect(describeGoalSources(goals)).toEqual({ line, perRow })
  })
})
