import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import express from 'express'
import type { RequestHandler } from 'express'

vi.mock('../services/reviews', () => ({
  NOTE_TYPES: ['event', 'learn', 'next'],
  NOTE_KINDS: ['party', 'work', 'family', 'outing', 'personal', 'dev'],
  listNotes: vi.fn(),
  addNote: vi.fn(),
  deleteNote: vi.fn(),
  updateNote: vi.fn(),
}))

import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import { createReviewsRouter } from './reviews'

const pass: RequestHandler = (_req, _res, next) => next()
const app = express()
  .use(express.json())
  .use('/api/reviews', createReviewsRouter({ userAuth: pass }))

const note = { id: 'n1', type: 'event', text: 'Trip', createdAt: '2026-11-14T00:00:00.000Z' }

describe('reviews routes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('guards every route with userAuth', async () => {
    const deny =
      (name: string): RequestHandler =>
      (_req, res) => {
        res.status(401).json({ error: name })
      }
    const guarded = express()
      .use(express.json())
      .use('/api/reviews', createReviewsRouter({ userAuth: deny('userAuth') }))
    expect((await request(guarded).get('/api/reviews/2026/11')).body).toEqual({
      error: 'userAuth',
    })
    expect((await request(guarded).delete('/api/reviews/2026/11/notes/n1')).body).toEqual({
      error: 'userAuth',
    })
    expect((await request(guarded).post('/api/reviews/2026/11/notes')).body).toEqual({
      error: 'userAuth',
    })
    expect((await request(guarded).patch('/api/reviews/2026/11/notes/n1')).body).toEqual({
      error: 'userAuth',
    })
  })

  describe('GET /api/reviews/:year/:month', () => {
    it('returns the notes for the month', async () => {
      vi.mocked(listNotes).mockResolvedValue([note] as never)
      const res = await request(app).get('/api/reviews/2026/11')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ year: 2026, month: 11, notes: [note] })
      expect(listNotes).toHaveBeenCalledWith(2026, 11)
    })

    it.each([
      ['1999', '1'],
      ['2101', '1'],
      ['2026', '0'],
      ['2026', '13'],
      ['abcd', '1'],
      ['2026', '1.5'],
    ])('rejects %s/%s with 400', async (year, month) => {
      const res = await request(app).get(`/api/reviews/${year}/${month}`)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid month' })
      expect(listNotes).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(listNotes).mockRejectedValue(new Error('boom'))
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const res = await request(app).get('/api/reviews/2026/11')
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
      errSpy.mockRestore()
    })
  })

  describe('POST /api/reviews/:year/:month/notes', () => {
    it('adds a trimmed note and returns 201', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      const res = await request(app)
        .post('/api/reviews/2026/11/notes')
        .send({ type: 'event', text: '  Trip  ' })
      expect(res.status).toBe(201)
      expect(res.body).toEqual(note)
      expect(addNote).toHaveBeenCalledWith(2026, 11, { type: 'event', text: 'Trip', source: 'app' })
    })

    it('stores line breaks, normalized', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      const res = await request(app)
        .post('/api/reviews/2026/11/notes')
        .send({ type: 'event', text: 'Trip\r\n\r\n\r\n- day 1\r\n' })
      expect(res.status).toBe(201)
      expect(addNote).toHaveBeenCalledWith(2026, 11, {
        type: 'event',
        text: 'Trip\n\n- day 1',
        source: 'app',
      })
    })

    it.each([
      [{ type: 'idea', text: 'x' }, 'Invalid type'],
      [{ text: 'x' }, 'Invalid type'],
      [{ type: 'event', text: '   ' }, 'Invalid text'],
      [{ type: 'event' }, 'Invalid text'],
      [{ type: 'event', text: 42 }, 'Invalid text'],
      [{ type: 'event', text: 'x'.repeat(501) }, 'Invalid text'],
    ])('rejects %j with 400', async (body, error) => {
      const res = await request(app).post('/api/reviews/2026/11/notes').send(body)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error })
      expect(addNote).not.toHaveBeenCalled()
    })

    it('passes a kind through', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      const res = await request(app)
        .post('/api/reviews/2026/11/notes')
        .send({ type: 'event', text: 'Dinner', kind: 'party' })
      expect(res.status).toBe(201)
      expect(addNote).toHaveBeenCalledWith(2026, 11, {
        type: 'event',
        text: 'Dinner',
        source: 'app',
        kind: 'party',
      })
    })

    it('passes a dev kind through', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      await request(app)
        .post('/api/reviews/2026/11/notes')
        .send({ type: 'event', text: 'Ship', kind: 'dev' })
      expect(addNote).toHaveBeenCalledWith(2026, 11, {
        type: 'event',
        text: 'Ship',
        source: 'app',
        kind: 'dev',
      })
    })

    it('passes no kind key without one', async () => {
      vi.mocked(addNote).mockResolvedValue(note as never)
      await request(app).post('/api/reviews/2026/11/notes').send({ type: 'event', text: 'x' })
      expect(vi.mocked(addNote).mock.calls[0][2]).not.toHaveProperty('kind')
    })

    it.each([
      { type: 'learn', text: 'x', kind: 'outing' },
      { type: 'event', text: 'x', kind: 'idea' },
      { type: 'event', text: 'x', kind: 'trip' },
      { type: 'event', text: 'x', kind: 'hobby' },
    ])('rejects kind %j with 400', async (body) => {
      const res = await request(app).post('/api/reviews/2026/11/notes').send(body)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid kind' })
      expect(addNote).not.toHaveBeenCalled()
    })

    it('rejects an invalid month with 400', async () => {
      const res = await request(app)
        .post('/api/reviews/2026/13/notes')
        .send({ type: 'event', text: 'x' })
      expect(res.status).toBe(400)
      expect(addNote).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(addNote).mockRejectedValue(new Error('boom'))
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const res = await request(app)
        .post('/api/reviews/2026/11/notes')
        .send({ type: 'event', text: 'x' })
      expect(res.status).toBe(500)
      errSpy.mockRestore()
    })
  })

  describe('PATCH /api/reviews/:year/:month/notes/:id', () => {
    const url = '/api/reviews/2026/11/notes/n1'

    it('updates the note and returns 200', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const res = await request(app).patch(url).send({ text: ' Fixed ', type: 'learn' })
      expect(res.status).toBe(200)
      expect(res.body).toEqual(note)
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'Fixed', type: 'learn' })
    })

    it('passes moveTo through', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 12,
        note,
      } as never)
      const res = await request(app)
        .patch(url)
        .send({ moveTo: { year: 2026, month: 12 } })
      expect(res.status).toBe(200)
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { moveTo: { year: 2026, month: 12 } })
    })

    it('ignores source', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      await request(app).patch(url).send({ text: 'a', source: 'api' })
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'a' })
    })

    it('passes kind null through to clear it', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const res = await request(app).patch(url).send({ kind: null })
      expect(res.status).toBe(200)
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { kind: null })
    })

    it('returns 400 when the stored note is not an event', async () => {
      vi.mocked(updateNote).mockResolvedValue({ status: 'kind-needs-event' })
      const res = await request(app).patch(url).send({ kind: 'outing' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid kind' })
    })

    it('returns 404 when the note does not exist', async () => {
      vi.mocked(updateNote).mockResolvedValue({ status: 'not-found' })
      const res = await request(app).patch(url).send({ text: 'a' })
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Note not found' })
    })

    it('rejects an invalid month with 400', async () => {
      const res = await request(app).patch('/api/reviews/2026/13/notes/n1').send({ text: 'a' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid month' })
      expect(updateNote).not.toHaveBeenCalled()
    })

    it('rejects an invalid id with 400', async () => {
      const res = await request(app).patch('/api/reviews/2026/11/notes/a%2Fb').send({ text: 'a' })
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'Invalid id' })
      expect(updateNote).not.toHaveBeenCalled()
    })

    it('updates text with line breaks', async () => {
      vi.mocked(updateNote).mockResolvedValue({
        status: 'updated',
        year: 2026,
        month: 11,
        note,
      } as never)
      const res = await request(app).patch(url).send({ text: 'a\nb' })
      expect(res.status).toBe(200)
      expect(updateNote).toHaveBeenCalledWith(2026, 11, 'n1', { text: 'a\nb' })
    })

    it.each([
      [{}, 'Nothing to update'],
      [{ text: '' }, 'Invalid text'],
      [{ type: 'x' }, 'Invalid type'],
      [{ moveTo: { year: 2026, month: 0 } }, 'Invalid month'],
    ])('rejects %j with 400', async (body, error) => {
      const res = await request(app).patch(url).send(body)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error })
      expect(updateNote).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(updateNote).mockRejectedValue(new Error('boom'))
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const res = await request(app).patch(url).send({ text: 'a' })
      expect(res.status).toBe(500)
      expect(res.body).toEqual({ error: 'Internal error' })
      errSpy.mockRestore()
    })
  })

  describe('DELETE /api/reviews/:year/:month/notes/:id', () => {
    it('deletes the note and returns 204', async () => {
      vi.mocked(deleteNote).mockResolvedValue('deleted')
      const res = await request(app).delete('/api/reviews/2026/11/notes/n1')
      expect(res.status).toBe(204)
      expect(deleteNote).toHaveBeenCalledWith(2026, 11, 'n1')
    })

    it('returns 404 when the note is not in that month', async () => {
      vi.mocked(deleteNote).mockResolvedValue('not-found')
      const res = await request(app).delete('/api/reviews/2026/11/notes/n1')
      expect(res.status).toBe(404)
      expect(res.body).toEqual({ error: 'Note not found' })
    })

    it('rejects an invalid month with 400', async () => {
      const res = await request(app).delete('/api/reviews/2026/0/notes/n1')
      expect(res.status).toBe(400)
      expect(deleteNote).not.toHaveBeenCalled()
    })

    it('returns 500 when Firestore fails', async () => {
      vi.mocked(deleteNote).mockRejectedValue(new Error('boom'))
      const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
      const res = await request(app).delete('/api/reviews/2026/11/notes/n1')
      expect(res.status).toBe(500)
      errSpy.mockRestore()
    })
  })
})
