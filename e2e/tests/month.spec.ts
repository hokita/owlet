import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNote, noteSection, openAddRow } from '../fixtures/notes'

const run = Date.now()

test('lands on the current month after signing in', async ({ page }) => {
  await signIn(page)
  const now = new Date()
  const title = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page).toHaveURL('/')
})

test('adds notes of each type and deletes one', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/2')
  await expect(page.getByRole('heading', { name: 'February 2001' })).toBeVisible()

  for (const type of ['event', 'learn', 'next'] as const) {
    await addNote(page, type, `${type} ${run}`)
  }

  await expect(page.getByRole('region', { name: 'Events' })).toContainText(`event ${run}`)
  await expect(page.getByRole('region', { name: 'Learned' })).toContainText(`learn ${run}`)
  await expect(page.getByRole('region', { name: 'Next steps' })).toContainText(`next ${run}`)

  const deleted = page.waitForResponse((res) => res.request().method() === 'DELETE')
  await page.getByRole('button', { name: `Delete "learn ${run}"` }).click()
  await expect(page.getByRole('status')).toContainText('Deleted')
  expect((await deleted).status()).toBe(204)

  await page.reload()
  await expect(page.getByText(`event ${run}`)).toBeVisible()
  await expect(page.getByText(`next ${run}`)).toBeVisible()
  await expect(page.getByText(`learn ${run}`)).toHaveCount(0)
})

test('Undo keeps the note', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/3')
  await addNote(page, 'event', `keep ${run}`)

  await page.getByRole('button', { name: `Delete "keep ${run}"` }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.reload()
  await expect(page.getByText(`keep ${run}`)).toBeVisible()
})

test.describe('at iPhone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('a long unbroken note wraps and keeps Delete inside the row', async ({ page }) => {
    await signIn(page)
    await page.goto('/2001/5')
    const text = `https://example.com/${'a'.repeat(120)}?run=${run}`
    await addNote(page, 'event', text)

    const textEl = page.getByText(text)
    await expect(textEl).toBeVisible()
    const row = page.getByRole('listitem').filter({ has: textEl })
    const rowBox = (await row.boundingBox())!
    const buttonBox = (await row.getByRole('button', { name: `Delete "${text}"` }).boundingBox())!

    expect(buttonBox.x).toBeGreaterThanOrEqual(rowBox.x)
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width)
    expect(await textEl.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  })
})

test.describe('on a touch-only phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('screen readers can still reach Delete', async ({ page }) => {
    await signIn(page)
    await page.goto('/2001/4')
    expect(await page.evaluate(() => matchMedia('(hover: none)').matches)).toBe(true)

    await addNote(page, 'event', `touch ${run}`)

    const deleteButton = page.getByRole('button', { name: `Delete "touch ${run}"` })
    await expect(deleteButton).toHaveCount(1)
    await deleteButton.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('status')).toContainText('Deleted')
  })
})

test('each section adds to itself and keeps its add row open for the next note', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/2001/6')
  await expect(page.getByRole('heading', { name: 'June 2001' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'New note' })).toHaveCount(0)

  await addNote(page, 'learn', `first ${run}`)
  const input = noteSection(page, 'learn').getByRole('textbox', { name: 'New note' })
  await expect(input).toHaveValue('')
  await expect(input).toBeFocused()

  await openAddRow(page, 'next')
  await expect(page.getByRole('textbox', { name: 'New note' })).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('textbox', { name: 'New note' })).toHaveCount(0)
  await expect(
    noteSection(page, 'next').getByRole('button', { name: 'Add next step' })
  ).toBeVisible()
})

test('moves between months with the arrows and the back button', async ({ page }) => {
  await signIn(page)
  await page.goto('/2026/1')
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('heading', { name: 'December 2025' })).toBeVisible()
  await expect(page).toHaveURL('/2025/12')

  await page.goBack()
  await expect(page.getByRole('heading', { name: 'January 2026' })).toBeVisible()

  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByRole('heading', { name: 'February 2026' })).toBeVisible()
})
