import { afterEach, describe, expect, it, vi } from 'vitest'

const { mockConnectAuthEmulator, mockSignInWithPopup, mockSignInWithEmailAndPassword } = vi.hoisted(
  () => ({
    mockConnectAuthEmulator: vi.fn(),
    mockSignInWithPopup: vi.fn(),
    mockSignInWithEmailAndPassword: vi.fn(),
  })
)

vi.mock('firebase/app', () => ({ initializeApp: () => ({ name: 'app' }) }))
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ name: 'auth' }),
  connectAuthEmulator: mockConnectAuthEmulator,
  GoogleAuthProvider: class {},
  signInWithPopup: mockSignInWithPopup,
  signInWithEmailAndPassword: mockSignInWithEmailAndPassword,
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  mockConnectAuthEmulator.mockReset()
  mockSignInWithPopup.mockReset()
  mockSignInWithEmailAndPassword.mockReset()
})

describe('firebase', () => {
  it('connects the Auth emulator at VITE_AUTH_EMULATOR_URL', async () => {
    vi.stubEnv('VITE_USE_AUTH_EMULATOR', 'true')
    vi.stubEnv('VITE_AUTH_EMULATOR_URL', 'http://localhost:19099')
    await import('./firebase')
    expect(mockConnectAuthEmulator).toHaveBeenCalledWith(
      { name: 'auth' },
      'http://localhost:19099',
      { disableWarnings: true }
    )
  })

  it('connects the Auth emulator at http://localhost:9099 when VITE_AUTH_EMULATOR_URL is not set', async () => {
    vi.stubEnv('VITE_USE_AUTH_EMULATOR', 'true')
    vi.stubEnv('VITE_AUTH_EMULATOR_URL', '')
    await import('./firebase')
    expect(mockConnectAuthEmulator).toHaveBeenCalledWith(
      { name: 'auth' },
      'http://localhost:9099',
      { disableWarnings: true }
    )
  })

  it('does not connect the Auth emulator when it is off', async () => {
    vi.stubEnv('VITE_USE_AUTH_EMULATOR', 'false')
    vi.stubEnv('VITE_AUTH_EMULATOR_URL', 'http://localhost:19099')
    await import('./firebase')
    expect(mockConnectAuthEmulator).not.toHaveBeenCalled()
  })
})

describe('signIn', () => {
  it('signs in with the e2e user when VITE_E2E is true', async () => {
    vi.stubEnv('VITE_E2E', 'true')
    vi.stubEnv('VITE_E2E_TEST_EMAIL', 'e2e@example.com')
    vi.stubEnv('VITE_E2E_TEST_PASSWORD', 'e2e-test-password-123')
    const { signIn } = await import('./firebase')
    await signIn()
    expect(mockSignInWithEmailAndPassword).toHaveBeenCalledWith(
      { name: 'auth' },
      'e2e@example.com',
      'e2e-test-password-123'
    )
    expect(mockSignInWithPopup).not.toHaveBeenCalled()
  })

  it('signs in with the Google popup otherwise', async () => {
    vi.stubEnv('VITE_E2E', 'false')
    const { signIn } = await import('./firebase')
    await signIn()
    expect(mockSignInWithPopup).toHaveBeenCalledWith({ name: 'auth' }, expect.any(Object))
    expect(mockSignInWithEmailAndPassword).not.toHaveBeenCalled()
  })
})
