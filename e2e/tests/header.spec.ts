import { expect, test, type Page } from '@playwright/test'
import { signIn } from '../fixtures/auth'

async function expectNameBesideTitle(page: Page, title: string) {
  const banner = page.getByRole('banner')
  const name = banner.getByText('owlet', { exact: true })
  const heading = banner.getByRole('heading', { level: 1, name: title })
  await expect(name).toBeVisible()
  await expect(heading).toBeVisible()

  const nameBox = await name.boundingBox()
  const headingBox = await heading.boundingBox()
  if (!nameBox || !headingBox) throw new Error('header text has no box')
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2
  expect(Math.abs(middle(nameBox) - middle(headingBox))).toBeLessThanOrEqual(2)
  expect(nameBox.x + nameBox.width).toBeLessThan(headingBox.x)
}

for (const width of [390, 360]) {
  test.describe(`header at ${width}px`, () => {
    test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true })

    test('shows the app name on the same row as the longest month name', async ({ page }) => {
      await signIn(page)
      await page.goto('/2026/9')

      await expectNameBesideTitle(page, 'September 2026')
    })
  })
}

test('shows the app name beside the year on the goals page', async ({ page }) => {
  await signIn(page)
  await page.goto('/2026/goals')

  await expectNameBesideTitle(page, '2026')
})
