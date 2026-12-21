import { expect, type APIRequestContext } from '@playwright/test'

export const API_TOKEN = `e2e-api-token-${'x'.repeat(50)}`
export const API_URL = 'http://localhost:8090'

export async function callMcpTool(
  request: APIRequestContext,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const res = await request.post(`${API_URL}/mcp`, {
    headers: {
      Authorization: `Bearer ${API_TOKEN}`,
      Accept: 'application/json, text/event-stream',
    },
    data: {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name, arguments: args },
    },
  })
  expect(res.status()).toBe(200)
  return res.text()
}

export function parseToolText(body: string): string {
  const data = body.trimStart().startsWith('{')
    ? body
    : body
        .split('\n')
        .find((line) => line.startsWith('data:'))
        ?.slice('data:'.length)
  const message = JSON.parse(data ?? '')
  return message.result.content[0].text
}

export async function addNoteOverMcp(
  request: APIRequestContext,
  args: {
    year: number
    month: number
    type: 'event' | 'learn' | 'next'
    text: string
    kind?: 'party' | 'work' | 'family' | 'outing' | 'personal' | 'dev'
  }
): Promise<string> {
  return callMcpTool(request, 'add_note', args)
}

export async function callGoalTool<T>(
  request: APIRequestContext,
  name: 'list_goals' | 'add_goal' | 'update_goal' | 'delete_goal',
  args: Record<string, unknown>
): Promise<T> {
  return JSON.parse(parseToolText(await callMcpTool(request, name, args))) as T
}
