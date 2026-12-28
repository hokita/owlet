import { expect, test, type Locator, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'

const run = Date.now()
const SLIDE = 'transform, translate, scale, rotate'

function transitionProperties(elements: Locator[]) {
  return Promise.all(
    elements.map((element) => element.evaluate((node) => getComputedStyle(node).transitionProperty))
  )
}

function pullArea(page: Page) {
  return page.locator('main > div[aria-live="polite"]')
}

async function expectMotionOnlyWithoutReduce(page: Page, row: Locator) {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await transitionProperties([row, pullArea(page)])).toEqual([SLIDE, 'height'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await transitionProperties([row, pullArea(page)])).toEqual(['none', 'none'])
}

test('row slides and the pull area animate only when reduced motion is off', async ({ page }) => {
  await signIn(page)
  await page.goto('/2004/3')
  await page.getByRole('button', { name: 'learn', exact: true }).click()
  await page.getByRole('textbox', { name: 'New note' }).fill(`motion ${run}`)
  await page.getByRole('button', { name: 'Add note' }).click()
  const noteRow = page.getByRole('button', { name: `Edit "motion ${run}"` }).locator('..')
  await expect(noteRow).toBeVisible()
  await expectMotionOnlyWithoutReduce(page, noteRow)

  await page.getByRole('link', { name: '2004 goals' }).click()
  await page.getByRole('button', { name: 'Add a 2004 goal' }).click()
  await page.getByRole('textbox', { name: 'New goal' }).fill(`goal ${run}`)
  await page.getByRole('button', { name: 'Add goal' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  const goalRow = page.getByRole('button', { name: `Edit goal "goal ${run}"` }).locator('..')
  await expect(goalRow).toBeVisible()
  await expectMotionOnlyWithoutReduce(page, goalRow)
})
