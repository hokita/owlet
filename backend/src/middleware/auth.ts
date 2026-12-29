import type { Request, Response, NextFunction } from 'express'
import { FirebaseAuthError, getAuth } from 'firebase-admin/auth'
import { bearerToken } from './bearerToken'

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

function allowedEmails(): Set<string> {
  return new Set(
    (process.env.ALLOWED_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean)
  )
}

export async function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = bearerToken(req)
  if (!token) {
    res.status(401).json({ error: 'Missing token' })
    return
  }
  try {
    const decoded = await getAuth().verifyIdToken(token)
    if (
      !decoded.email ||
      !decoded.email_verified ||
      !allowedEmails().has(decoded.email.toLowerCase())
    ) {
      console.warn('Rejected sign-in:', {
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.email_verified,
      })
      res.status(401).json({ error: 'Unauthorized' })
      return
    }
    next()
  } catch (err) {
    console.warn(
      'verifyIdToken failed:',
      err instanceof FirebaseAuthError ? err.code : errorText(err)
    )
    res.status(401).json({ error: 'Invalid token' })
  }
}
