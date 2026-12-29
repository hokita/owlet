import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest'
import express from 'express'
import type { Server } from 'node:http'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { createRateLimiter } from '../middleware/rateLimit'
import type { RateLimiter } from '../middleware/rateLimit'
import { createMcpRequestHandler } from '../mcp/server'

const HOUR_MS = 3_600_000

function urlOf(server: Server): URL {
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error(`MCP test server is not on a TCP port: ${address}`)
  }
  return new URL(`http://127.0.0.1:${address.port}/mcp`)
}

export function useMcpServer() {
  let limiter: RateLimiter
  let server: Server
  let url: URL
  const clients: Client[] = []

  beforeAll(async () => {
    const delegating: RateLimiter = { take: () => limiter.take() }
    const app = express()
      .use(express.json())
      .all('/mcp', createMcpRequestHandler({ limiter: delegating }))
    server = app.listen(0)
    await new Promise((resolve) => server.once('listening', resolve))
    url = urlOf(server)
  })

  afterAll(() => new Promise((resolve) => server.close(resolve)))

  beforeEach(() => {
    vi.clearAllMocks()
    limiter = createRateLimiter({ limit: 1000, windowMs: HOUR_MS })
  })

  afterEach(async () => {
    await Promise.all(clients.splice(0).map((c) => c.close()))
  })

  return {
    url: () => url,
    limitCallsTo: (limit: number) => {
      limiter = createRateLimiter({ limit, windowMs: HOUR_MS })
    },
    connect: async (options?: ConstructorParameters<typeof Client>[1]) => {
      const client = new Client({ name: 'test', version: '0' }, options)
      await client.connect(new StreamableHTTPClientTransport(url))
      clients.push(client)
      return client
    },
  }
}

export function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content
  if (first?.type !== 'text') throw new Error(`Expected a text result, got ${first?.type}`)
  return first.text
}
