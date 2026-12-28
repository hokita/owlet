import { expect, test, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { deleteRow } from '../fixtures/rows'
import { addNote, noteSection, openAddRow } from '../fixtures/notes'

const run = Date.now()

async function typeLines(page: Page, lines: string[]) {
  const input = await openAddRow(page, 'event')
  for (const [i, line] of lines.entries()) {
    if (i > 0) await page.keyboard.press('Enter')
    if (line) await page.keyboard.type(line)
  }
  return input
}

test('adds a multi-line note and keeps its lines after a reload', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/9')
  await expect(page.getByRole('heading', { name: 'September 2001' })).toBeVisible()

  await typeLines(page, [`Trip ${run}`, '- day 1', '', '', '', '- day 2'])
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^Edit "Trip ${run}`) })).toBeVisible()

  await page.reload()
  const edit = page.getByRole('button', { name: new RegExp(`^Edit "Trip ${run}`) })
  await expect(edit).toBeVisible()
  expect(await edit.innerText()).toBe(`Trip ${run}\n- day 1\n\n- day 2`)

  const height = (await edit.boundingBox())!.height
  await addNote(page, 'event', `one ${run}`)
  const single = page.getByRole('button', { name: `Edit "one ${run}"` })
  expect(height).toBeGreaterThan((await single.boundingBox())!.height)
})

test('⌘/Ctrl+Return sends', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/9')
  const input = await openAddRow(page, 'event')
  await input.fill(`shortcut ${run}`)
  await input.press('ControlOrMeta+Enter')
  await expect(page.getByRole('button', { name: `Edit "shortcut ${run}"` })).toBeVisible()
})

test('the box stops growing at 5 lines', async ({ page }) => {
  await signIn(page)
  await page.goto('/2001/9')
  const input = await openAddRow(page, 'event')
  const lines = (n: number) => Array.from({ length: n }, (_, i) => `l${i + 1}`)

  await input.fill(lines(5).join('\n'))
  const h5 = (await input.boundingBox())!.height
  await input.fill(lines(8).join('\n'))
  const h8 = (await input.boundingBox())!.height
  expect(h8).toBe(h5)
  expect(await input.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)
})

test.describe('at iPhone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('the Undo toast leaves a 5-line draft in the last add row uncovered', async ({ page }) => {
    await signIn(page)
    await page.goto('/2001/9')
    for (let i = 1; i <= 6; i++) await addNote(page, 'event', `pad ${i} ${run}`)
    const input = await openAddRow(page, 'next')
    await input.fill(['a', 'b', 'c', 'd', 'e'].join('\n'))
    await deleteRow(page.getByRole('button', { name: `Delete "pad 6 ${run}"` }))
    const toast = page.getByRole('status')
    await expect(toast).toContainText('Deleted')
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const add = noteSection(page, 'next').getByRole('button', { name: 'Add note' })
    await expect(async () => {
      const addBox = (await add.boundingBox())!
      const toastBox = (await toast.locator('div').first().boundingBox())!
      expect(addBox.y + addBox.height).toBeLessThanOrEqual(toastBox.y)
    }).toPass()
  })
})
