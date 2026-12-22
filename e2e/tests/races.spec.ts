import { expect, test, type Page, type Route } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNoteOverMcp, callMcpTool, parseToolText } from '../fixtures/mcp'

const run = Date.now()

async function addEvent(page: Page, text: string) {
  await page.getByRole('button', { name: 'event', exact: true }).click()
  await page.getByRole('textbox', { name: 'New note' }).fill(text)
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByText(text)).toBeVisible()
}

async function holdNextPatch(page: Page): Promise<() => Promise<void>> {
  let held: Route | null = null
  await page.route('**/api/reviews/**/notes/*', async (route) => {
    if (route.request().method() !== 'PATCH' || held) return route.fallback()
    held = route
  })
  return async () => {
    await expect.poll(() => held !== null).toBe(true)
    await held?.continue()
    await page.unroute('**/api/reviews/**/notes/*')
  }
}

test('a note moved while you go to its new month shows there and stays out of the old one', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/2004/3')
  await expect(page.getByRole('heading', { name: 'March 2004' })).toBeVisible()
  const text = `race move ${run}`
  await addEvent(page, text)

  const release = await holdNextPatch(page)
  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByLabel('Month', { exact: true }).fill('2004-04')
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByRole('heading', { name: 'April 2004' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Events' })).toBeVisible()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('heading', { name: 'March 2004' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Events' })).toBeVisible()
  await expect(page.getByText(text)).toHaveCount(0)

  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByRole('heading', { name: 'April 2004' })).toBeVisible()
  await release()
  await expect(page.getByText(text)).toBeVisible()

  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('heading', { name: 'March 2004' })).toBeVisible()
  await expect(page.getByText(text)).toHaveCount(0)
})

test("a note can't be deleted while its save is in flight", async ({ page }) => {
  await signIn(page)
  await page.goto('/2004/5')
  await expect(page.getByRole('heading', { name: 'May 2004' })).toBeVisible()
  const text = `race save ${run}`
  await addEvent(page, text)

  const release = await holdNextPatch(page)
  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('textbox', { name: 'Edit note' }).fill(`${text}!`)
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await expect(page.getByRole('button', { name: `Delete "${text}!"` })).toBeDisabled()
  await release()
  await expect(page.getByRole('button', { name: `Delete "${text}!"` })).toBeEnabled()

  await page.reload()
  await expect(page.getByText(`${text}!`)).toBeVisible()
})

test('Muse deleting a note from the month it left gets Note not found and the note stays', async ({
  page,
  request,
}) => {
  const text = `race muse ${run}`
  const added = await addNoteOverMcp(request, { year: 2004, month: 6, type: 'event', text })
  const id = JSON.parse(parseToolText(added)).id
  const moved = await callMcpTool(request, 'update_note', {
    year: 2004,
    month: 6,
    id,
    moveTo: { year: 2004, month: 7 },
  })
  expect(moved).not.toContain('"isError":true')

  const deleted = await callMcpTool(request, 'delete_note', { year: 2004, month: 6, id })
  expect(deleted).toContain('"isError":true')
  expect(parseToolText(deleted)).toBe('Note not found')

  await signIn(page)
  await page.goto('/2004/7')
  await expect(page.getByText(text)).toBeVisible()
})
