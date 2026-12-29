import type { Request, RequestHandler, Response } from 'express'
import { McpServer, createMcpHandler } from '@modelcontextprotocol/server'
import { toNodeHandler } from '@modelcontextprotocol/node'
import type { RateLimiter } from '../middleware/rateLimit'
import { registerGoalTools } from './goalTools'
import { registerNoteTools } from './noteTools'

function createOwletMcpServer({ limiter }: { limiter: RateLimiter }): McpServer {
  const server = new McpServer({ name: 'owlet', version: '1.0.0' })
  registerNoteTools(server, limiter)
  registerGoalTools(server, limiter)
  return server
}

function logMcpError(err: Error) {
  console.error('MCP request failed:', err.message)
}

export function createMcpRequestHandler({ limiter }: { limiter: RateLimiter }): RequestHandler {
  const factory = () => {
    const server = createOwletMcpServer({ limiter })
    server.server.onerror = logMcpError
    return server
  }
  const handle = toNodeHandler(createMcpHandler(factory, { onerror: logMcpError }), {
    onerror: logMcpError,
  })
  return (req: Request, res: Response) => {
    void handle(req, res, req.body)
  }
}
