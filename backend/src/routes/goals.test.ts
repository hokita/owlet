import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import express from 'express'
import type { RequestHandler } from 'express'

vi.mock('../services/goals', () => ({
  MAX_GOALS_PER_YEAR: 20,
  listGoals: vi.fn(),
  addGoal: vi.fn(),
  updateGoal: vi.fn(),
  deleteGoal: vi.fn(),
}))

import { addGoal, deleteGoal, listGoals, updateGoal } from '../services/goals'
import type { Goal } from '../services/goals'
import { createGoalsRouter } from './goals'

const pass: RequestHandler = (_req, _res, next) => next()
const app = express()
  .use(express.json())
  .use('/api/years', createGoalsRouter({ userAuth: pass }))

const goal: Goal = { id: 'g1', text: 'Run', source: 'app', createdAt: '2026-12-21T00:00:00.000Z' }

describe('goals routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('guards every route with userAuth', async () => {
    const deny: RequestHandler = (_req, res) => {
      res.status(401).json({ error: 'userAuth' })
    }
    const guarded = express()
      .use(express.json())
      .use('/api/years', createGoalsRouter({ userAuth: deny }))
    for (const res of [
      await request(guarded).get('/api/years/2027/goals'),
      await request(guarded).post('/api/years/2027/goals').send({ text: 'Run' }),
      await request(guarded).patch('/api/years/2027/goals/g1').send({ text: 'Run' }),
      await request(guarded).delete('/api/years/2027/goals/g1'),
    ]) {
      expect(res.body).toEqual({ error: 'userAuth' })
    }
    expect(listGoals).not.toHaveBeenCalled()
    expect(addGoal).not.toHaveBeenCalled()
    expect(updateGoal).not.toHaveBeenCalled()
    expect(deleteGoal).not.toHaveBeenCalled()
  })

  describe('GET /api/years/:year/goals', () => {
    it('returns the goals for the year', async () => {
      vi.mocked(listGoals).mockResolvedValue([goal])
      const res = await request(app).get('/api/years/2027/goals')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ year: 2027, goals: [goal] })
      expect(listGoals).toHaveBeenCalledWith(2027)
    })

    it.each(['1999', '2101', 'abcd', '2027.5'])('rejects year %s', async (year) => {
      const res = await request(app).get(`/api/years/${year}/goals`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid year' })
      expect(listGoals).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(listGoals).mockRejectedValue(new Error('boom'))
      const res = await request(app).get('/api/years/2027/goals')
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
    })
  })

  describe('POST /api/years/:year/goals', () => {
    it('adds a normalized goal from the app and returns 201', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'created', goal })
      const res = await request(app).post('/api/years/2027/goals').send({ text: ' Run ' })
      expect(res.status).toBe(201)
      expect(res.body).toEqual(goal)
      expect(addGoal).toHaveBeenCalledWith(2027, { text: 'Run', source: 'app' })
    })

    it('returns 200 with the existing goal for a duplicate', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'exists', goal })
      const res = await request(app).post('/api/years/2027/goals').send({ text: 'run' })
      expect(res.status).toBe(200)
      expect(res.body).toEqual(goal)
    })

    it('returns 409 when the year is full', async () => {
      vi.mocked(addGoal).mockResolvedValue({ status: 'full' })
      const res = await request(app).post('/api/years/2027/goals').send({ text: 'One more' })
      expect(res.status).toBe(409)
      expect(res.body).toEqual({ error: 'Too many goals' })
    })

    it.each([[{ text: 'x'.repeat(201) }], [{ text: '   ' }], [{}], [{ text: 3 }]])(
      'rejects %j',
      async (body) => {
        const res = await request(app).post('/api/years/2027/goals').send(body)
        expect(res.status).toBe(400)
        expect(res.body).toEqual({ error: 'Invalid text' })
        expect(addGoal).not.toHaveBeenCalled()
      }
    )

    it('rejects an invalid year', async () => {
      const res = await request(app).post('/api/years/1999/goals').send({ text: 'Run' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid year' })
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(addGoal).mockRejectedValue(new Error('boom'))
      const res = await request(app).post('/api/years/2027/goals').send({ text: 'Run' })
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
    })
  })

  describe('PATCH /api/years/:year/goals/:id', () => {
    it('updates the text', async () => {
      const updated: Goal = { ...goal, text: 'Run more' }
      vi.mocked(updateGoal).mockResolvedValue({ status: 'updated', goal: updated })
      const res = await request(app).patch('/api/years/2027/goals/g1').send({ text: ' Run more ' })
      expect(res.status).toBe(200)
      expect(res.body).toEqual(updated)
      expect(updateGoal).toHaveBeenCalledWith(2027, 'g1', 'Run more')
    })

    it('returns 404 for a missing goal', async () => {
      vi.mocked(updateGoal).mockResolvedValue({ status: 'not-found' })
      const res = await request(app).patch('/api/years/2027/goals/g1').send({ text: 'Run' })
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Goal not found' })
    })

    it('needs something to update', async () => {
      const res = await request(app).patch('/api/years/2027/goals/g1').send({})
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Nothing to update' })
    })

    it('rejects invalid text', async () => {
      const res = await request(app).patch('/api/years/2027/goals/g1').send({ text: '' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid text' })
      expect(updateGoal).not.toHaveBeenCalled()
    })

    it('rejects an invalid year', async () => {
      const res = await request(app).patch('/api/years/2200/goals/g1').send({ text: 'Run' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid year' })
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(updateGoal).mockRejectedValue(new Error('boom'))
      const res = await request(app).patch('/api/years/2027/goals/g1').send({ text: 'Run' })
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
    })
  })

  describe('DELETE /api/years/:year/goals/:id', () => {
    it('deletes the goal', async () => {
      vi.mocked(deleteGoal).mockResolvedValue(undefined)
      const res = await request(app).delete('/api/years/2027/goals/g1')
      expect(res.status).toBe(204)
      expect(deleteGoal).toHaveBeenCalledWith(2027, 'g1')
    })

    it('rejects an invalid year', async () => {
      const res = await request(app).delete('/api/years/abc/goals/g1')
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid year' })
      expect(deleteGoal).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(deleteGoal).mockRejectedValue(new Error('boom'))
      const res = await request(app).delete('/api/years/2027/goals/g1')
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
    })
  })
})
