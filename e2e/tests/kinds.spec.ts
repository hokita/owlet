import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNoteOverMcp, callMcpTool, parseToolText } from '../fixtures/mcp'

const run = Date.now()

test('picks, changes and drops an event kind in the app', async ({ page }) => {
  await signIn(page)
  await page.goto('/2002/3')
  await expect(page.getByRole('heading', { name: 'March 2002' })).toBeVisible()

  const text = `kind ${run}`
  const row = () => page.getByRole('listitem').filter({ hasText: text })

  await page.getByRole('button', { name: 'event', exact: true }).click()
  await page.getByRole('button', { name: 'Party', exact: true }).click()
  await page.getByRole('textbox', { name: 'New note' }).fill(text)
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(row().getByRole('img', { name: 'Party' })).toBeVisible()

  await page.reload()
  await expect(row().getByRole('img', { name: 'Party' })).toBeVisible()

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'Personal', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(row().getByRole('img', { name: 'Personal' })).toBeVisible()

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'Dev', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(row().getByRole('img', { name: 'Dev' })).toBeVisible()

  await page.getByRole('button', { name: `Edit "${text}"` }).click()
  await page.getByRole('button', { name: 'learn', exact: true }).click()
  await page.getByRole('button', { name: 'Save' }).click()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Learned' })).toContainText(text)
  await expect(row().getByRole('img', { name: 'Dev' })).toHaveCount(0)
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
  const row = page.getByRole('listitem').filter({ hasText: text })
  await expect(row.getByRole('img', { name: 'Work' })).toBeVisible()

  const cleared = await callMcpTool(request, 'update_note', {
    year: 2002,
    month: 4,
    id,
    kind: null,
  })
  expect(cleared).not.toContain('"isError":true')
  await page.reload()
  await expect(row).toBeVisible()
  await expect(row.getByRole('img', { name: 'Work' })).toHaveCount(0)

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
  const devRow = page.getByRole('listitem').filter({ hasText: devText })
  await expect(devRow.getByRole('img', { name: 'Dev' })).toBeVisible()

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
