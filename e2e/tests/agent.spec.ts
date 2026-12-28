import { expect, test } from '@playwright/test'
import { signIn } from '../fixtures/auth'
import { addNoteOverMcp, API_TOKEN, API_URL } from '../fixtures/mcp'
import { addNote } from '../fixtures/notes'

const run = Date.now()

test('an agent adds a note over MCP with the API token, and the month says so once', async ({
  page,
  request,
}) => {
  const body = await addNoteOverMcp(request, {
    year: 2001,
    month: 6,
    type: 'learn',
    text: `agent ${run}`,
  })
  expect(body).toContain(`agent ${run}`)
  expect(body).toContain('\\"source\\":\\"api\\"')
  expect(body).not.toContain('"isError":true')

  await signIn(page)
  await page.goto('/2001/6')
  const row = page.getByRole('listitem').filter({ hasText: `agent ${run}` })
  await expect(row).toBeVisible()
  await expect(page.getByText(/notes? this month, (all )?added by your agent$/)).toBeVisible()
  await expect(row.getByRole('img', { name: 'Added by an agent' })).toHaveCount(0)
})

test('in a month with notes from the app and the agent, only agent rows carry the badge', async ({
  page,
  request,
}) => {
  await signIn(page)
  await page.goto('/2005/2')
  await addNote(page, 'event', `mine ${run}`)
  await addNoteOverMcp(request, { year: 2005, month: 2, type: 'learn', text: `theirs ${run}` })
  await page.reload()

  await expect(page.getByText('2 notes this month, 1 added by your agent')).toBeVisible()
  const badge = (text: string) =>
    page
      .getByRole('listitem')
      .filter({ hasText: text })
      .getByRole('img', { name: 'Added by an agent' })
  await expect(badge(`theirs ${run}`)).toBeVisible()
  await expect(badge(`mine ${run}`)).toHaveCount(0)
})

test('a wrong token cannot add a note', async ({ request }) => {
  const res = await request.post(`${API_URL}/api/reviews/2001/6/notes`, {
    headers: { Authorization: `Bearer ${'y'.repeat(64)}` },
    data: { type: 'learn', text: `wrong token ${run}` },
  })
  expect(res.status()).toBe(401)
})

test('the API token cannot use the REST API', async ({ request }) => {
  const headers = { Authorization: `Bearer ${API_TOKEN}` }
  expect((await request.get(`${API_URL}/api/reviews/2001/6`, { headers })).status()).toBe(401)
  expect(
    (
      await request.post(`${API_URL}/api/reviews/2001/6/notes`, {
        headers,
        data: { type: 'learn', text: `rest token ${run}` },
      })
    ).status()
  ).toBe(401)
  expect(
    (await request.delete(`${API_URL}/api/reviews/2001/6/notes/x`, { headers })).status()
  ).toBe(401)
})

test('Muse adds a multi-line note over MCP and the app shows its lines', async ({
  page,
  request,
}) => {
  const body = await addNoteOverMcp(request, {
    year: 2001,
    month: 6,
    type: 'learn',
    text: `agent lines ${run}\r\nline 2`,
  })
  expect(body).not.toContain('"isError":true')

  await signIn(page)
  await page.goto('/2001/6')
  const row = page.getByRole('listitem').filter({ hasText: `agent lines ${run}` })
  const text = row.getByRole('button', { name: /^Edit "/ })
  await expect(text).toBeVisible()
  expect(await text.innerText()).toBe(`agent lines ${run}\nline 2`)
})
