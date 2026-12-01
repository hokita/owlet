import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import request from 'supertest'
import { getAuth } from 'firebase-admin/auth'
import { initFirebase } from '../config/firebase'
import { authMiddleware } from './auth'

const PROJECT_ID = 'demo-owlet-test'
const PASSWORD = 'emulator-password-123'

const app = express()
app.get('/t', authMiddleware, (_req, res) => res.json({ ok: true }))

function identityToolkit(method: string, body: object, owner = false) {
  return fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:${method}?key=fake-api-key`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(owner ? { Authorization: 'Bearer owner' } : {}),
      },
      body: JSON.stringify(body),
    }
  )
}

async function signedInUser(
  email: string,
  verified: boolean
): Promise<{ localId: string; idToken: string }> {
  const signUp = await identityToolkit('signUp', { email, password: PASSWORD })
  expect(signUp.ok).toBe(true)
  const { localId } = (await signUp.json()) as { localId: string }
  if (verified) {
    const update = await identityToolkit('update', { localId, emailVerified: true }, true)
    expect(update.ok).toBe(true)
  }
  const signIn = await identityToolkit('signInWithPassword', {
    email,
    password: PASSWORD,
    returnSecureToken: true,
  })
  expect(signIn.ok).toBe(true)
  const { idToken } = (await signIn.json()) as { idToken: string }
  return { localId, idToken }
}

function expiredEmulatorToken(uid: string, email: string): string {
  const now = Math.floor(Date.now() / 1000)
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url')
  const header = encode({ alg: 'none', typ: 'JWT' })
  const payload = encode({
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    sub: uid,
    user_id: uid,
    email,
    email_verified: true,
    auth_time: now,
    iat: now - 7200,
    exp: now - 3600,
  })
  return `${header}.${payload}.`
}

beforeAll(() => {
  process.env.FIREBASE_PROJECT_ID = PROJECT_ID
  initFirebase()
})

beforeEach(async () => {
  process.env.ALLOWED_EMAILS = 'allowed@example.com'
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const res = await fetch(
    `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' }
  )
  expect(res.ok).toBe(true)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('verifyIdToken against the Auth emulator', () => {
  it('decodes an emulator token', async () => {
    const { localId, idToken } = await signedInUser('allowed@example.com', true)

    const decoded = await getAuth().verifyIdToken(idToken)

    expect(decoded.uid).toBe(localId)
    expect(decoded.email).toBe('allowed@example.com')
    expect(decoded.email_verified).toBe(true)
  })

  it('rejects a malformed token with auth/argument-error', async () => {
    await expect(getAuth().verifyIdToken('not-a-jwt')).rejects.toMatchObject({
      code: 'auth/argument-error',
    })
  })

  it('rejects an expired token with auth/id-token-expired', async () => {
    const { localId } = await signedInUser('allowed@example.com', true)

    await expect(
      getAuth().verifyIdToken(expiredEmulatorToken(localId, 'allowed@example.com'))
    ).rejects.toMatchObject({ code: 'auth/id-token-expired' })
  })
})

describe('authMiddleware against the Auth emulator', () => {
  it('lets an allowed verified user through', async () => {
    const { idToken } = await signedInUser('allowed@example.com', true)

    const res = await request(app).get('/t').set('Authorization', `Bearer ${idToken}`)

    expect(res.status).toBe(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('rejects a verified user who is not on the allowlist', async () => {
    const { idToken } = await signedInUser('other@example.com', true)

    const res = await request(app).get('/t').set('Authorization', `Bearer ${idToken}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Unauthorized' })
  })

  it('rejects an allowed user whose email is not verified', async () => {
    const { idToken } = await signedInUser('allowed@example.com', false)

    const res = await request(app).get('/t').set('Authorization', `Bearer ${idToken}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Unauthorized' })
  })

  it('rejects an expired token from an allowed user', async () => {
    const { localId } = await signedInUser('allowed@example.com', true)

    const res = await request(app)
      .get('/t')
      .set('Authorization', `Bearer ${expiredEmulatorToken(localId, 'allowed@example.com')}`)

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid token' })
  })

  it('rejects a malformed token', async () => {
    const res = await request(app).get('/t').set('Authorization', 'Bearer not-a-jwt')

    expect(res.status).toBe(401)
    expect(res.body).toEqual({ error: 'Invalid token' })
  })
})
