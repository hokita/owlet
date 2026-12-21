import { Router } from 'express'
import type { Request, RequestHandler, Response } from 'express'
import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import { parseGoalId, parseGoalText, parseGoalUpdate } from '../services/goalInput'
import { parseYear } from '../services/noteInput'

function yearOf(req: Request, res: Response): number | null {
  const year = parseYear(req.params.year)
  if (year === null) res.status(400).json({ error: 'Invalid year' })
  return year
}

function idOf(req: Request, res: Response): string | null {
  const id = parseGoalId(req.params.id)
  if (id === null) res.status(400).json({ error: 'Invalid id' })
  return id
}

function internalError(res: Response, message: string, err: unknown) {
  console.error(message, err)
  res.status(500).json({ error: 'Internal error' })
}

export function createGoalsRouter({ userAuth }: { userAuth: RequestHandler }): Router {
  const router = Router()

  router.get('/:year/goals', userAuth, async (req, res) => {
    const year = yearOf(req, res)
    if (year === null) return
    try {
      res.json({ year, goals: await listGoals(year) })
    } catch (err) {
      internalError(res, 'Failed to list goals', err)
    }
  })

  router.post('/:year/goals', userAuth, async (req, res) => {
    const year = yearOf(req, res)
    if (year === null) return
    const text = parseGoalText(req.body?.text)
    if (text === null) {
      res.status(400).json({ error: 'Invalid text' })
      return
    }
    try {
      const result = await addGoal(year, { text, source: 'app' })
      if (result.status === 'full') {
        res.status(409).json({ error: 'Too many goals' })
        return
      }
      res.status(result.status === 'created' ? 201 : 200).json(result.goal)
    } catch (err) {
      internalError(res, 'Failed to add goal', err)
    }
  })

  router.patch('/:year/goals/:id', userAuth, async (req, res) => {
    const year = yearOf(req, res)
    if (year === null) return
    const id = idOf(req, res)
    if (id === null) return
    const parsed = parseGoalUpdate(req.body ?? {})
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      const result = await updateGoal(year, id, parsed.text)
      if (result.status === 'not-found') {
        res.status(404).json({ error: 'Goal not found' })
        return
      }
      res.json(result.goal)
    } catch (err) {
      internalError(res, 'Failed to update goal', err)
    }
  })

  router.delete('/:year/goals/:id', userAuth, async (req, res) => {
    const year = yearOf(req, res)
    if (year === null) return
    const id = idOf(req, res)
    if (id === null) return
    try {
      await deleteGoal(year, id)
      res.status(204).end()
    } catch (err) {
      internalError(res, 'Failed to delete goal', err)
    }
  })

  return router
}
