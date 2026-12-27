import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNoteOverMcp, callMcpTool, parseToolText } from '../fixtures/mcp'

const run = Date.now()

test('picks, changes and drops an event kind in the app', async ({ page }) => {
  await signIn(page)
  await page.goto('/2002/3')
  await expect(page.getByRole('heading', { name: 'March 2002' })).toBeVisible()

  const text = `kind ${run}`
  const edit = () => page.getByRole('button', { name: `Edit "${text}"` })

  await page.getByRole('button', { name: 'event', exact: true }).click()
  await page.getByRole('button', { name: 'Party', exact: true }).click()
  await page.getByRole('textbox', { name: 'New note' }).fill(text)
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(edit()).toHaveAccessibleDescription('Party')
  await expect(edit().getByText('Party', { exact: true })).toBeVisible()

  await page.reload()
  await expect(edit()).toHaveAccessibleDescription('Party')

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(edit()).toHaveAccessibleDescription('Personal')

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'Dev', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(edit()).toHaveAccessibleDescription('Dev')

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'learn', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Learned' })).toContainText(text)
  await expect(edit()).not.toHaveAttribute('aria-describedby')
})

test('an agent sets and clears an event kind over MCP', async ({ page, request }) => {
  const text = `agent kind ${run}`
  const added = await addNoteOverMcp(request, {
    year: 2002,
    month: 4,
    type: 'event',
    text,
    kind: 'work',
  })
  expect(added).toContain('\\"kind\\":\\"work\\"')
  const id = JSON.parse(parseToolText(added)).id

  await signIn(page)
  await page.goto('/2002/4')
  const edit = page.getByRole('button', { name: `Edit "${text}"` })
  await expect(edit).toHaveAccessibleDescription('Work')

  const cleared = await callMcpTool(request, 'update_note', {
    year: 2002,
    month: 4,
    id,
    kind: null,
  })
  expect(cleared).not.toContain('"isError":true')
  await page.reload()
  await expect(edit).toBeVisible()
  await expect(edit).not.toHaveAttribute('aria-describedby')

  const rejected = await callMcpTool(request, 'add_note', {
    year: 2002,
    month: 4,
    type: 'learn',
    text: `agent learn ${run}`,
    kind: 'outing',
  })
  expect(rejected).toContain('"isError":true')

  const devText = `agent dev ${run}`
  await addNoteOverMcp(request, { year: 2002, month: 4, type: 'event', text: devText, kind: 'dev' })
  await page.reload()
  await expect(page.getByRole('button', { name: `Edit "${devText}"` })).toHaveAccessibleDescription(
    'Dev'
  )

  const hobby = await callMcpTool(request, 'add_note', {
    year: 2002,
    month: 4,
    type: 'event',
    text: `agent hobby ${run}`,
    kind: 'hobby',
  })
  expect(hobby).toContain('"isError":true')
  expect(hobby).toContain("'hobby' is now 'personal'")
})
