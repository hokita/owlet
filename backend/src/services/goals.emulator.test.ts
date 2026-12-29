import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Timestamp, getFirestore } from 'firebase-admin/firestore'
import { initFirebase } from '../config/firebase'
import { MAX_GOALS_PER_YEAR } from '../domain'
import { addGoal, deleteGoal, listGoals, updateGoal } from './goals'

const PROJECT_ID = 'demo-owlet-test'
const ISO_MILLIS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/

async function clearFirestore(): Promise<void> {
  const res = await fetch(
    `http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  )
  expect(res.ok).toBe(true)
}

function stored(path: string) {
  return getFirestore().doc(path).get()
}

async function goalCount(year: number): Promise<number> {
  return (await getFirestore().collection(`years/${year}/goals`).get()).size
}

async function created(year: number, text: string, source: 'app' | 'api' = 'app') {
  const result = await addGoal(year, { text, source })
  if (result.status !== 'created') throw new Error(`expected created, got ${result.status}`)
  return result.goal
}

beforeAll(() => {
  process.env.FIREBASE_PROJECT_ID = PROJECT_ID
  initFirebase()
})

beforeEach(clearFirestore)

describe('addGoal', () => {
  it('stores the goal and stamps the year doc', async () => {
    const goal = await created(2027, 'Run a half marathon')

    const year = await stored('years/2027')
    expect(year.get('year')).toBe(2027)
    expect(year.get('updatedAt')).toBeInstanceOf(Timestamp)

    const doc = await stored(`years/2027/goals/${goal.id}`)
    expect(doc.get('text')).toBe('Run a half marathon')
    expect(doc.get('source')).toBe('app')
    const createdAt = doc.get('createdAt') as Timestamp
    expect(createdAt).toBeInstanceOf(Timestamp)
    expect(goal).toEqual({
      id: goal.id,
      text: 'Run a half marathon',
      source: 'app',
      createdAt: createdAt.toDate().toISOString(),
    })
    expect(goal.createdAt).toMatch(ISO_MILLIS)
  })

  it('returns the existing goal for the same text in any case or spacing', async () => {
    const first = await created(2027, 'Read 24 books', 'app')

    const again = await addGoal(2027, { text: 'read 24 BOOKS', source: 'api' })

    expect(again).toEqual({ status: 'exists', goal: first })
    expect(await goalCount(2027)).toBe(1)
  })

  it('allows the same text in another year', async () => {
    await created(2026, 'Read 24 books')

    const result = await addGoal(2027, { text: 'Read 24 books', source: 'app' })

    expect(result.status).toBe('created')
  })

  it(`refuses goal ${MAX_GOALS_PER_YEAR + 1} and writes nothing`, async () => {
    expect(MAX_GOALS_PER_YEAR).toBe(20)
    for (let i = 0; i < MAX_GOALS_PER_YEAR; i++) await created(2027, `Goal ${i}`)

    const result = await addGoal(2027, { text: 'One more', source: 'app' })

    expect(result).toEqual({ status: 'full' })
    expect(await goalCount(2027)).toBe(MAX_GOALS_PER_YEAR)
  })

  it('still returns an existing goal when the year is full', async () => {
    for (let i = 0; i < MAX_GOALS_PER_YEAR; i++) await created(2027, `Goal ${i}`)

    const result = await addGoal(2027, { text: 'goal 3', source: 'api' })

    expect(result.status).toBe('exists')
  })

  it('never goes over the limit with concurrent adds', async () => {
    for (let i = 0; i < MAX_GOALS_PER_YEAR - 1; i++) await created(2027, `Goal ${i}`)

    const results = await Promise.all([
      addGoal(2027, { text: 'Last A', source: 'app' }),
      addGoal(2027, { text: 'Last B', source: 'api' }),
    ])

    expect(results.map((r) => r.status).sort()).toEqual(['created', 'full'])
    expect(await goalCount(2027)).toBe(MAX_GOALS_PER_YEAR)
  })
})

describe('listGoals', () => {
  it('returns the year goals in creation order', async () => {
    await created(2027, 'first')
    await created(2027, 'second')
    await created(2026, 'other year')

    const goals = await listGoals(2027)

    expect(goals.map((g) => g.text)).toEqual(['first', 'second'])
  })

  it('returns nothing for a year without goals', async () => {
    expect(await listGoals(2030)).toEqual([])
  })

  it('lists a goal stored without source as app', async () => {
    await getFirestore()
      .doc('years/2027/goals/legacy')
      .set({ text: 'Legacy', createdAt: Timestamp.now() })

    const [goal] = await listGoals(2027)

    expect(goal.source).toBe('app')
  })
})

describe('updateGoal', () => {
  it('changes the text and keeps source and createdAt', async () => {
    const goal = await created(2027, 'Ship owlet yearly goals', 'api')

    const result = await updateGoal(2027, goal.id, 'Ship owlet yearly goals by March')

    expect(result).toEqual({
      status: 'updated',
      goal: { ...goal, text: 'Ship owlet yearly goals by March' },
    })
    const doc = await stored(`years/2027/goals/${goal.id}`)
    expect(doc.get('text')).toBe('Ship owlet yearly goals by March')
    expect(doc.get('source')).toBe('api')
    expect((await stored('years/2027')).get('updatedAt')).toBeInstanceOf(Timestamp)
  })

  it('reports a missing goal and creates nothing', async () => {
    const result = await updateGoal(2027, 'missing', 'Text')

    expect(result).toEqual({ status: 'not-found' })
    expect((await stored('years/2027/goals/missing')).exists).toBe(false)
  })
})

describe('deleteGoal', () => {
  it('removes only that goal', async () => {
    const keep = await created(2027, 'keep')
    const drop = await created(2027, 'drop')

    await deleteGoal(2027, drop.id)

    expect((await listGoals(2027)).map((g) => g.id)).toEqual([keep.id])
  })

  it('resolves for a missing goal', async () => {
    await expect(deleteGoal(2027, 'missing')).resolves.toBeUndefined()
  })
})
