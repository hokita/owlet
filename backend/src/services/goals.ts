import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { MAX_GOALS_PER_YEAR } from '../domain'
import { goalKey } from './goalInput'
import { parseStoredGoal } from './storedDocs'

export type GoalSource = 'app' | 'api'

export interface Goal {
  id: string
  text: string
  source: GoalSource
  createdAt: string
}

export type AddGoalResult = { status: 'created' | 'exists'; goal: Goal } | { status: 'full' }

export type UpdateGoalResult = { status: 'updated'; goal: Goal } | { status: 'not-found' }

function yearRef(year: number) {
  return getFirestore().collection('years').doc(String(year))
}

function goalsRef(year: number) {
  return yearRef(year).collection('goals')
}

function yearStamp(year: number) {
  return { year, updatedAt: FieldValue.serverTimestamp() }
}

export async function listGoals(year: number): Promise<Goal[]> {
  const snap = await goalsRef(year).orderBy('createdAt', 'asc').get()
  return snap.docs.map((doc) => parseStoredGoal(doc.id, doc.data()))
}

export async function addGoal(
  year: number,
  input: { text: string; source: GoalSource }
): Promise<AddGoalResult> {
  const goals = goalsRef(year)
  const key = goalKey(input.text)
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(goals.orderBy('createdAt', 'asc'))
    const same = snap.docs.find((doc) => goalKey(String(doc.get('text'))) === key)
    if (same) return { status: 'exists', goal: parseStoredGoal(same.id, same.data()) }
    if (snap.size >= MAX_GOALS_PER_YEAR) return { status: 'full' }
    const ref = goals.doc()
    const createdAt = Timestamp.now()
    tx.set(yearRef(year), yearStamp(year), { merge: true })
    tx.create(ref, { text: input.text, source: input.source, createdAt })
    return {
      status: 'created',
      goal: { id: ref.id, ...input, createdAt: createdAt.toDate().toISOString() },
    }
  })
}

export async function updateGoal(
  year: number,
  id: string,
  text: string
): Promise<UpdateGoalResult> {
  const ref = goalsRef(year).doc(id)
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const stored = snap.data()
    if (stored === undefined) return { status: 'not-found' }
    tx.update(ref, { text })
    tx.set(yearRef(year), yearStamp(year), { merge: true })
    return { status: 'updated', goal: parseStoredGoal(id, { ...stored, text }) }
  })
}

export async function deleteGoal(year: number, id: string): Promise<void> {
  await goalsRef(year).doc(id).delete()
}
