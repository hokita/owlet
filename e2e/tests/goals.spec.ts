import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { callGoalTool } from '../fixtures/mcp'

const run = Date.now()

test('adds, edits, undoes a delete and deletes a goal on the month screen', async ({ page }) => {
  await signIn(page)
  await page.goto('/2003/1')
  const goals = page.getByRole('region', { name: '2003 goals' })

  await goals.getByRole('button', { name: 'Add a goal for 2003' }).click()
  await goals.getByRole('textbox', { name: 'New goal' }).fill(`Half marathon ${run}`)
  await goals.getByRole('button', { name: 'Add goal' }).click()
  await expect(
    goals.getByRole('button', { name: `Edit goal "Half marathon ${run}"` })
  ).toBeVisible()

  await page.reload()
  await goals.getByRole('button', { name: `Edit goal "Half marathon ${run}"` }).click()
  await goals.getByRole('textbox', { name: 'Goal text' }).fill(`Full marathon ${run}`)
  await goals.getByRole('button', { name: 'Save' }).click()
  await expect(
    goals.getByRole('button', { name: `Edit goal "Full marathon ${run}"` })
  ).toBeVisible()

  await page.reload()
  const row = goals.getByRole('button', { name: `Edit goal "Full marathon ${run}"` })
  await expect(row).toBeVisible()
  await goals.getByRole('button', { name: `Delete goal "Full marathon ${run}"` }).click()
  await expect(goals.getByRole('status')).toContainText('Goal deleted')
  await goals.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()

  const deleted = page.waitForResponse(
    (res) => res.request().method() === 'DELETE' && res.url().includes('/api/years/2003/goals/')
  )
  await goals.getByRole('button', { name: `Delete goal "Full marathon ${run}"` }).click()
  expect((await deleted).status()).toBe(204)
  await page.reload()
  await expect(goals.getByRole('button', { name: 'Hide' })).toBeVisible()
  await expect(row).toHaveCount(0)
})

test('December links to planning next year, and each year shows only its goals', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/2003/1')
  const goals2003 = page.getByRole('region', { name: '2003 goals' })
  await goals2003.getByRole('button', { name: 'Add a goal for 2003' }).click()
  await goals2003.getByRole('textbox', { name: 'New goal' }).fill(`Plan ahead ${run}`)
  await goals2003.getByRole('button', { name: 'Add goal' }).click()
  await expect(goals2003.getByText(`Plan ahead ${run}`)).toBeVisible()

  await page.goto('/2002/12')
  await expect(page.getByRole('region', { name: '2002 goals' })).toBeVisible()
  await expect(page.getByText(`Plan ahead ${run}`)).toHaveCount(0)

  await page.getByRole('button', { name: 'Plan 2003 goals' }).click()
  await expect(page).toHaveURL('/2003/1')
  await expect(page.getByRole('heading', { name: 'January 2003' })).toBeVisible()
  await expect(goals2003.getByText(`Plan ahead ${run}`)).toBeVisible()

  const deleted = page.waitForResponse((res) => res.request().method() === 'DELETE')
  await goals2003.getByRole('button', { name: `Delete goal "Plan ahead ${run}"` }).click()
  expect((await deleted).status()).toBe(204)
})

test('a goal Muse adds shows with the agent badge', async ({ page, request }) => {
  const added = await callGoalTool<{ status: string; goal: { id: string } }>(request, 'add_goal', {
    year: 2003,
    text: `Read 24 books ${run}`,
  })
  expect(added.status).toBe('created')

  await signIn(page)
  await page.goto('/2003/1')
  const goals = page.getByRole('region', { name: '2003 goals' })
  const row = goals.getByRole('listitem').filter({ hasText: `Read 24 books ${run}` })
  await expect(row.getByRole('img', { name: 'Added by an agent' })).toBeVisible()

  const deleted = page.waitForResponse((res) => res.request().method() === 'DELETE')
  await goals.getByRole('button', { name: `Delete goal "Read 24 books ${run}"` }).click()
  expect((await deleted).status()).toBe(204)
})
