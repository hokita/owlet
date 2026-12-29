import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockSignIn } = vi.hoisted(() => ({
  mockSignIn: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('../firebase', () => ({ signIn: mockSignIn }))

import LoginPage from './LoginPage'

describe('LoginPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renders the sign-in button', () => {
    render(<LoginPage />)
    expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument()
  })

  it('calls signIn when the button is pressed', async () => {
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1))
  })

  it('shows an error message when sign-in fails', async () => {
    mockSignIn.mockRejectedValue(new Error('popup blocked'))
    render(<LoginPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    expect(await screen.findByText('Sign-in failed.')).toBeInTheDocument()
  })
})
