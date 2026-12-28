import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNote, noteSection, saveEdit } from '../fixtures/notes'
import { addNoteOverMcp, callMcpTool, parseToolText } from '../fixtures/mcp'

const run = Date.now()

test("edits a note's text and type in the app", async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/8')
  await expect(page.getByRole('heading', { name: 'August 2001' })).toBeVisible()

  await addNote(page, 'event', `edit ${run}`)

  await page.getByRole('button', { name: `Edit "edit ${run}"` }).click()
  const editor = noteSection(page, 'event').getByRole('textbox', { name: 'Edit note' })
  await expect(editor).toBeFocused()
  await editor.fill(`edited ${run}`)
  await page.getByRole('button', { name: 'learn', exact: true }).click()
  await saveEdit(page)
  await expect(page.getByRole('region', { name: 'Learned' })).toContainText(`edited ${run}`)

  await page.reload()
  await expect(page.getByRole('region', { name: 'Learned' })).toContainText(`edited ${run}`)
  await expect(page.getByText(`edit ${run}`)).toHaveCount(0)
})

test('moves a note to another month', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/10')
  await expect(page.getByRole('heading', { name: 'October 2001' })).toBeVisible()

  await addNote(page, 'event', `move ${run}`)

  await page.getByRole('button', { name: `Edit "move ${run}"` }).click()
  await page.getByLabel('Month', { exact: true }).fill('2001-11')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('status')).toContainText('Saved and moved to Nov 2001')
  await expect(page.getByText(`move ${run}`)).toHaveCount(0)

  await page.goto('/2001/11')
  await expect(page.getByText(`move ${run}`)).toBeVisible()

  await page.goto('/2001/10')
  await expect(page.getByRole('heading', { name: 'October 2001' })).toBeVisible()
  await expect(page.getByText(`move ${run}`)).toHaveCount(0)
})

test.describe('on a touch phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('Muse update_note shows after pulling to refresh, still marked as from the agent', async ({
    page,
    request,
  }) => {
    const added = await addNoteOverMcp(request, {
      year: 2001,
      month: 12,
      type: 'event',
      text: `muse edit ${run}`,
    })
    const id = JSON.parse(parseToolText(added)).id

    await signIn(page)
    await page.goto('/2001/12')
    await expect(page.getByText(`muse edit ${run}`)).toBeVisible()

    const updated = await callMcpTool(request, 'update_note', {
      year: 2001,
      month: 12,
      id,
      text: `muse edited ${run}`,
      source: 'app',
    })
    expect(updated).not.toContain('"isError":true')

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 195, y: 200 }],
    })
    for (const y of [260, 320, 380, 420]) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: 195, y }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })

    await expect(page.getByText(`muse edited ${run}`)).toBeVisible()
    await expect(page.getByText('1 note this month, added by your agent')).toBeVisible()
  })
})
