import { expect, test, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'

const run = Date.now()

async function transitionProperties(page: Page) {
  const noteRow = page.getByRole('button', { name: `Edit "motion ${run}"` }).locator('..')
  const goalRow = page.getByRole('button', { name: `Edit goal "goal ${run}"` }).locator('..')
  const pullArea = page.locator('main > div[aria-live="polite"]')
  return Promise.all(
    [noteRow, goalRow, pullArea].map((element) =>
      element.evaluate((node) => getComputedStyle(node).transitionProperty)
    )
  )
}

test('row slides and the pull area animate only when reduced motion is off', async ({ page }) => {
  await signIn(page)
  await page.goto('/2004/3')
  await page.getByRole('button', { name: 'learn', exact: true }).click()
  await page.getByRole('textbox', { name: 'New note' }).fill(`motion ${run}`)
  await page.getByRole('button', { name: 'Add note' }).click()
  await page.getByRole('button', { name: 'Add a goal for 2004' }).click()
  await page.getByRole('textbox', { name: 'New goal' }).fill(`goal ${run}`)
  await page.getByRole('button', { name: 'Add goal' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: `Edit goal "goal ${run}"` })).toBeVisible()

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const slide = 'transform, translate, scale, rotate'
  expect(await transitionProperties(page)).toEqual([slide, slide, 'height'])

  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await transitionProperties(page)).toEqual(['none', 'none', 'none'])
})
