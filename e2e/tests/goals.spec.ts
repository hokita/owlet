import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { deleteRow } from '../fixtures/rows'
import { callGoalTool } from '../fixtures/mcp'

const run = Date.now()

test('adds, edits, undoes a delete and deletes a goal on the goals tab', async ({ page }) => {
  await signIn(page)
  await page.goto('/2003/goals')
  const goals = page.getByRole('region', { name: '2003 goals' })

  await goals.getByRole('button', { name: 'Add a 2003 goal' }).click()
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
  await deleteRow(goals.getByRole('button', { name: `Delete goal "Full marathon ${run}"` }))
  await expect(goals.getByRole('status')).toContainText('Goal deleted')
  await goals.getByRole('button', { name: 'Undo' }).click()
  await expect(row).toBeVisible()

  const deleted = page.waitForResponse(
    (res) => res.request().method() === 'DELETE' && res.url().includes('/api/years/2003/goals/')
  )
  await deleteRow(goals.getByRole('button', { name: `Delete goal "Full marathon ${run}"` }))
  expect((await deleted).status()).toBe(204)
  await page.reload()
  await expect(goals.getByRole('button', { name: 'Add a 2003 goal' })).toBeVisible()
  await expect(row).toHaveCount(0)
})

test('the goals tab opens from a month, plans next year in December, and goes back', async ({
  page,
}) => {
  await signIn(page)
  await page.goto('/2003/goals')
  const goals2003 = page.getByRole('region', { name: '2003 goals' })
  await goals2003.getByRole('button', { name: 'Add a 2003 goal' }).click()
  await goals2003.getByRole('textbox', { name: 'New goal' }).fill(`Plan ahead ${run}`)
  await goals2003.getByRole('button', { name: 'Add goal' }).click()
  await expect(goals2003.getByText(`Plan ahead ${run}`)).toBeVisible()

  await page.goto('/2002/12')
  await expect(page.getByRole('region', { name: '2002 goals' })).toHaveCount(0)
  await page.getByRole('link', { name: '2002 goals' }).click()
  await expect(page).toHaveURL('/2002/goals')
  await expect(page.getByRole('heading', { name: '2002', exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: '2002 goals' })).toBeVisible()
  await expect(page.getByText(`Plan ahead ${run}`)).toHaveCount(0)

  await page.getByRole('button', { name: 'Plan 2003 goals' }).click()
  await expect(page).toHaveURL('/2003/goals')
  await expect(goals2003.getByText(`Plan ahead ${run}`)).toBeVisible()

  await page.goBack()
  await expect(page).toHaveURL('/2002/goals')
  await page.getByRole('link', { name: 'December' }).click()
  await expect(page).toHaveURL('/2002/12')
  await expect(page.getByRole('heading', { name: 'December 2002' })).toBeVisible()

  await page.goto('/2003/goals')
  const deleted = page.waitForResponse((res) => res.request().method() === 'DELETE')
  await deleteRow(goals2003.getByRole('button', { name: `Delete goal "Plan ahead ${run}"` }))
  expect((await deleted).status()).toBe(204)
})

test('a goal Muse adds is marked once under the heading', async ({ page, request }) => {
  const added = await callGoalTool<{ status: string; goal: { id: string } }>(request, 'add_goal', {
    year: 2003,
    text: `Read 24 books ${run}`,
  })
  expect(added.status).toBe('created')

  await signIn(page)
  await page.goto('/2003/goals')
  const goals = page.getByRole('region', { name: '2003 goals' })
  const row = goals.getByRole('listitem').filter({ hasText: `Read 24 books ${run}` })
  await expect(row).toBeVisible()
  await expect(goals.getByText('Added by your agent')).toBeVisible()
  await expect(row.getByRole('img', { name: 'Added by an agent' })).toHaveCount(0)

  const deleted = page.waitForResponse((res) => res.request().method() === 'DELETE')
  await deleteRow(goals.getByRole('button', { name: `Delete goal "Read 24 books ${run}"` }))
  expect((await deleted).status()).toBe(204)
})
