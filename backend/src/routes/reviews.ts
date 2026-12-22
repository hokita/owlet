import { Router } from 'express'
import type { Request, RequestHandler, Response } from 'express'
import { addNote, deleteNote, listNotes, updateNote } from '../services/reviews'
import { parseNoteId, parseNoteInput, parseNoteUpdate, parseYearMonth } from '../services/noteInput'

function parseMonth(req: Request) {
  return parseYearMonth(req.params.year, req.params.month)
}

function internalError(res: Response, message: string, err: unknown) {
  console.error(message, err)
  res.status(500).json({ error: 'Internal error' })
}

export function createReviewsRouter({ userAuth }: { userAuth: RequestHandler }): Router {
  const router = Router()

  router.get('/:year/:month', userAuth, async (req, res) => {
    const ym = parseMonth(req)
    if (!ym) {
      res.status(400).json({ error: 'Invalid month' })
      return
    }
    try {
      const notes = await listNotes(ym.year, ym.month)
      res.json({ ...ym, notes })
    } catch (err) {
      internalError(res, 'Failed to list notes', err)
    }
  })

  router.post('/:year/:month/notes', userAuth, async (req, res) => {
    const ym = parseMonth(req)
    if (!ym) {
      res.status(400).json({ error: 'Invalid month' })
      return
    }
    const input = parseNoteInput(req.body ?? {})
    if (!input.ok) {
      res.status(400).json({ error: input.error })
      return
    }
    try {
      const note = await addNote(ym.year, ym.month, {
        type: input.type,
        text: input.text,
        source: 'app',
        ...(input.kind && { kind: input.kind }),
      })
      res.status(201).json(note)
    } catch (err) {
      internalError(res, 'Failed to add note', err)
    }
  })

  router.patch('/:year/:month/notes/:id', userAuth, async (req, res) => {
    const ym = parseMonth(req)
    if (!ym) {
      res.status(400).json({ error: 'Invalid month' })
      return
    }
    const id = parseNoteId(req.params.id)
    if (!id) {
      res.status(400).json({ error: 'Invalid id' })
      return
    }
    const parsed = parseNoteUpdate(req.body ?? {})
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    try {
      const result = await updateNote(ym.year, ym.month, id, parsed.update)
      if (result.status === 'not-found') {
        res.status(404).json({ error: 'Note not found' })
        return
      }
      if (result.status === 'kind-needs-event') {
        res.status(400).json({ error: 'Invalid kind' })
        return
      }
      res.json(result.note)
    } catch (err) {
      internalError(res, 'Failed to update note', err)
    }
  })

  router.delete('/:year/:month/notes/:id', userAuth, async (req, res) => {
    const ym = parseMonth(req)
    if (!ym) {
      res.status(400).json({ error: 'Invalid month' })
      return
    }
    try {
      if ((await deleteNote(ym.year, ym.month, req.params.id)) === 'not-found') {
        res.status(404).json({ error: 'Note not found' })
        return
      }
      res.status(204).end()
    } catch (err) {
      internalError(res, 'Failed to delete note', err)
    }
  })

  return router
}
