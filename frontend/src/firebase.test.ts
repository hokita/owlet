import { afterEach, describe, expect, it, vi } from 'vitest'

const { mockConnectAuthEmulator } = vi.hoisted(() => ({ mockConnectAuthEmulator: vi.fn() }))

vi.mock('firebase/app', () => ({ initializeApp: () => ({ name: 'app' }) }))
vi.mock('firebase/auth', () => ({
  getAuth: () => ({ name: 'auth' }),
  connectAuthEmulator: mockConnectAuthEmulator,
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
  mockConnectAuthEmulator.mockReset()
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
