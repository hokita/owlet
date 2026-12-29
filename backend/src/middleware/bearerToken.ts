import type { Request } from 'express'

export function bearerToken(req: Pick<Request, 'headers'>): string | undefined {
  return req.headers.authorization?.split('Bearer ')[1]
}
