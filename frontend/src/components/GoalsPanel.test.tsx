import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { mockApi } = vi.hoisted(() => ({
  mockApi: { getGoals: vi.fn(), addGoal: vi.fn(), updateGoal: vi.fn(), deleteGoal: vi.fn() },
}))
vi.mock('../api', () => ({ api: mockApi }))

import GoalsPanel from './GoalsPanel'
import GoalsProvider from '../GoalsProvider'
import type { Goal } from '../goals'

const run: Goal = { id: 'g1', text: 'Run', source: 'app', createdAt: '2026-12-01T00:00:00.000Z' }
const read: Goal = {
  id: 'g2',
  text: 'Read 24 books',
  source: 'api',
  createdAt: '2026-12-02T00:00:00.000Z',
}

async function renderLoaded(goals: Goal[] = [run, read]) {
  mockApi.getGoals.mockResolvedValue({ year: 2027, goals })
  const view = render(<GoalsPanel year={2027} />, { wrapper: GoalsProvider })
  await waitFor(() =>
    expect(screen.queryByRole('status', { name: 'Loading goals' })).not.toBeInTheDocument()
  )
  return view
}

function panel() {
  return screen.getByRole('region', { name: '2027 goals' })
}

function rows() {
  return within(panel())
    .queryAllByRole('button', { name: /^Edit goal/ })
    .map((b) => b.textContent)
}

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.deleteGoal.mockResolvedValue(undefined)
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GoalsPanel', () => {
  it('shows the year heading and the goals in order', async () => {
    await renderLoaded()
    expect(screen.getByRole('heading', { name: '2027 goals' })).toHaveTextContent(/^2027 goals$/)
    expect(rows()).toEqual(['Run', 'Read 24 books'])
    expect(mockApi.getGoals).toHaveBeenCalledWith(2027)
  })

  it('marks goals added by an agent', async () => {
    await renderLoaded()
    const [appRow, agentRow] = within(panel()).getAllByRole('listitem')
    expect(within(appRow).queryByRole('img', { name: 'Added by an agent' })).toBeNull()
    expect(within(agentRow).getByRole('img', { name: 'Added by an agent' })).toBeInTheDocument()
  })

  it('shows one placeholder for the goals while they load', () => {
    mockApi.getGoals.mockReturnValue(new Promise(() => {}))
    render(<GoalsPanel year={2027} />, { wrapper: GoalsProvider })
    expect(screen.getByRole('status', { name: 'Loading goals' })).toBeInTheDocument()
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument()
  })

  it('says when the year has no goals', async () => {
    await renderLoaded([])
    expect(screen.getByText('No goals for 2027 yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Add a goal for 2027' })).toBeInTheDocument()
  })

  it('shows a load error with Retry', async () => {
    mockApi.getGoals.mockRejectedValueOnce(new Error('API error: 500'))
    render(<GoalsPanel year={2027} />, { wrapper: GoalsProvider })
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load 2027 goals.")
    mockApi.getGoals.mockResolvedValue({ year: 2027, goals: [run] })
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(rows()).toEqual(['Run']))
  })

  describe('adding', () => {
    function openAdd() {
      fireEvent.click(screen.getByRole('button', { name: 'Add a goal for 2027' }))
      return screen.getByRole('textbox', { name: 'New goal' })
    }

    it('asks what the goal is and names the button Add goal', async () => {
      await renderLoaded([run])
      expect(openAdd()).toHaveAttribute('placeholder', 'What do you want to do in 2027?')
      expect(screen.getByRole('button', { name: 'Add goal' })).toBeInTheDocument()
    })

    it('adds a trimmed goal and keeps the box open and empty', async () => {
      await renderLoaded([run])
      const box = openAdd()
      expect(box).toHaveFocus()
      mockApi.addGoal.mockResolvedValue(read)
      fireEvent.change(box, { target: { value: '  Read 24 books ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
      await waitFor(() => expect(rows()).toEqual(['Run', 'Read 24 books']))
      expect(mockApi.addGoal).toHaveBeenCalledWith(2027, 'Read 24 books')
      expect(screen.getByRole('textbox', { name: 'New goal' })).toHaveValue('')
    })

    it('keeps text typed while an add is in flight', async () => {
      await renderLoaded([run])
      const box = openAdd()
      let resolve: (goal: Goal) => void = () => {}
      mockApi.addGoal.mockReturnValue(new Promise((r) => (resolve = r)))
      fireEvent.change(box, { target: { value: 'Read 24 books' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
      fireEvent.change(box, { target: { value: 'Learn to swim' } })
      await act(async () => resolve(read))
      expect(rows()).toEqual(['Run', 'Read 24 books'])
      expect(box).toHaveValue('Learn to swim')
    })

    it('adds with Cmd or Ctrl+Return', async () => {
      await renderLoaded([run])
      const box = openAdd()
      mockApi.addGoal.mockResolvedValue(read)
      fireEvent.change(box, { target: { value: 'Read 24 books' } })
      fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true })
      await waitFor(() => expect(mockApi.addGoal).toHaveBeenCalledTimes(1))
    })

    it('keeps line breaks from a plain Return', async () => {
      await renderLoaded([run])
      const box = openAdd()
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(mockApi.addGoal).not.toHaveBeenCalled()
    })

    it('keeps the text and shows why when adding fails', async () => {
      await renderLoaded([run])
      const box = openAdd()
      mockApi.addGoal.mockRejectedValue(new Error('API error: 409'))
      fireEvent.change(box, { target: { value: 'One more' } })
      fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not add: 2027 already has 20 goals'
      )
      expect(box).toHaveValue('One more')
    })

    it("can't add an empty goal", async () => {
      await renderLoaded([run])
      fireEvent.change(openAdd(), { target: { value: '   ' } })
      expect(screen.getByRole('button', { name: 'Add goal' })).toBeDisabled()
    })

    it('limits a goal to 200 characters and counts from 150', async () => {
      await renderLoaded([run])
      const box = openAdd()
      expect(box).toHaveAttribute('maxLength', '200')
      fireEvent.change(box, { target: { value: 'x'.repeat(150) } })
      expect(screen.queryByText('150/200')).toBeNull()
      fireEvent.change(box, { target: { value: 'x'.repeat(151) } })
      expect(screen.getByText('151/200')).toBeInTheDocument()
    })

    it('Cancel and Escape close the box', async () => {
      await renderLoaded([run])
      openAdd()
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(screen.queryByRole('textbox', { name: 'New goal' })).toBeNull()
      fireEvent.keyDown(openAdd(), { key: 'Escape' })
      expect(screen.queryByRole('textbox', { name: 'New goal' })).toBeNull()
    })
  })

  describe('editing', () => {
    function openEdit(text: string) {
      fireEvent.click(screen.getByRole('button', { name: `Edit goal "${text}"` }))
      return screen.getByRole('textbox', { name: 'Goal text' })
    }

    it('edits a goal in place', async () => {
      await renderLoaded()
      const box = openEdit('Run')
      expect(box).toHaveValue('Run')
      expect(box).toHaveFocus()
      mockApi.updateGoal.mockResolvedValue({ ...run, text: 'Run a full marathon' })
      fireEvent.change(box, { target: { value: ' Run a full marathon ' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(mockApi.updateGoal).toHaveBeenCalledWith(2027, 'g1', 'Run a full marathon')
      expect(screen.queryByRole('textbox', { name: 'Goal text' })).toBeNull()
      await waitFor(() => expect(rows()).toEqual(['Run a full marathon', 'Read 24 books']))
    })

    it("can't be edited or deleted until its save finishes", async () => {
      await renderLoaded()
      let resolve: (goal: Goal) => void = () => {}
      mockApi.updateGoal.mockReturnValue(new Promise((r) => (resolve = r)))
      fireEvent.change(openEdit('Run'), { target: { value: 'Run more' } })
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      const row = screen.getByRole('button', { name: 'Edit goal "Run more"' })
      expect(row).toBeDisabled()
      fireEvent.click(row)
      expect(screen.queryByRole('textbox', { name: 'Goal text' })).toBeNull()
      expect(screen.getByRole('button', { name: 'Delete goal "Run more"' })).toBeDisabled()
      const content = within(panel()).getAllByTestId('goal-row-content')[0]
      fireEvent.touchStart(content, { touches: [{ clientX: 300, clientY: 10 }] })
      fireEvent.touchMove(content, { touches: [{ clientX: 150, clientY: 12 }] })
      fireEvent.touchEnd(content)
      expect(rows()).toEqual(['Run more', 'Read 24 books'])
      expect(screen.queryByRole('status')).toBeNull()
      await act(async () => resolve({ ...run, text: 'Run more' }))
      expect(screen.getByRole('button', { name: 'Edit goal "Run more"' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Delete goal "Run more"' })).toBeEnabled()
      expect(screen.getByRole('button', { name: 'Edit goal "Read 24 books"' })).toBeEnabled()
    })

    it('sends nothing when the text is unchanged', async () => {
      await renderLoaded()
      openEdit('Run')
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      expect(mockApi.updateGoal).not.toHaveBeenCalled()
      expect(rows()).toEqual(['Run', 'Read 24 books'])
    })

    it('Cancel restores the row', async () => {
      await renderLoaded()
      fireEvent.change(openEdit('Run'), { target: { value: 'Changed' } })
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
      expect(rows()).toEqual(['Run', 'Read 24 books'])
      expect(mockApi.updateGoal).not.toHaveBeenCalled()
    })

    it('editing another goal switches the box', async () => {
      await renderLoaded()
      openEdit('Run')
      fireEvent.click(screen.getByRole('button', { name: 'Edit goal "Read 24 books"' }))
      expect(screen.getByRole('textbox', { name: 'Goal text' })).toHaveValue('Read 24 books')
    })
  })

  describe('deleting', () => {
    it('deletes from the Delete button with an undo', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete goal "Run"' }))
      expect(rows()).toEqual(['Read 24 books'])
      expect(screen.getByRole('status')).toHaveTextContent('Goal deleted')
      fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
      expect(rows()).toEqual(['Run', 'Read 24 books'])
      act(() => vi.advanceTimersByTime(6000))
      expect(mockApi.deleteGoal).not.toHaveBeenCalled()
    })

    it('sends the delete after 5 seconds', async () => {
      await renderLoaded()
      vi.useFakeTimers()
      fireEvent.click(screen.getByRole('button', { name: 'Delete goal "Run"' }))
      await act(async () => vi.advanceTimersByTime(5000))
      expect(mockApi.deleteGoal).toHaveBeenCalledWith(2027, 'g1')
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('shows the red delete layer only while a goal is swiped', async () => {
      await renderLoaded()
      const content = within(panel()).getAllByTestId('goal-row-content')[0]
      expect(within(panel()).queryByText('Delete', { selector: 'div' })).toBeNull()
      fireEvent.touchStart(content, { touches: [{ clientX: 300, clientY: 10 }] })
      fireEvent.touchMove(content, { touches: [{ clientX: 250, clientY: 10 }] })
      expect(within(panel()).getByText('Delete', { selector: 'div' })).toBeInTheDocument()
      fireEvent.touchEnd(content)
      expect(within(panel()).queryByText('Delete', { selector: 'div' })).toBeNull()
    })

    it('deletes on a long swipe left', async () => {
      await renderLoaded()
      const content = within(panel()).getAllByTestId('goal-row-content')[0]
      fireEvent.touchStart(content, { touches: [{ clientX: 300, clientY: 10 }] })
      fireEvent.touchMove(content, { touches: [{ clientX: 150, clientY: 12 }] })
      fireEvent.touchEnd(content)
      expect(rows()).toEqual(['Read 24 books'])
    })
  })

  describe('collapsing', () => {
    it('hides the goals, shows a count and remembers it', async () => {
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
      expect(rows()).toEqual([])
      expect(within(panel()).getByText('2 ·')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Show' })).toHaveAttribute('aria-expanded', 'false')
      expect(localStorage.getItem('owlet.goalsCollapsed')).toBe('1')
    })

    it('keeps typed text in open editors across Hide and Show', async () => {
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Add a goal for 2027' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'New goal' }), {
        target: { value: 'Learn to swim' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Edit goal "Run"' }))
      fireEvent.change(screen.getByRole('textbox', { name: 'Goal text' }), {
        target: { value: 'Run more' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
      expect(screen.queryByRole('textbox', { name: 'New goal' })).toBeNull()
      fireEvent.click(screen.getByRole('button', { name: 'Show' }))
      expect(screen.getByRole('textbox', { name: 'New goal' })).toHaveValue('Learn to swim')
      expect(screen.getByRole('textbox', { name: 'Goal text' })).toHaveValue('Run more')
    })

    it('starts collapsed when remembered', async () => {
      localStorage.setItem('owlet.goalsCollapsed', '1')
      await renderLoaded()
      expect(rows()).toEqual([])
      fireEvent.click(screen.getByRole('button', { name: 'Show' }))
      expect(rows()).toEqual(['Run', 'Read 24 books'])
      expect(localStorage.getItem('owlet.goalsCollapsed')).toBe('0')
    })

    it('still works when storage is unavailable', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked')
      })
      await renderLoaded()
      fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
      expect(rows()).toEqual([])
    })
  })
})
