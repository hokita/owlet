import { useState } from 'react'
import { signIn } from '../firebase'

export default function LoginPage() {
  const [error, setError] = useState<string | null>(null)

  async function handleSignIn() {
    try {
      await signIn()
      setError(null)
    } catch {
      setError('Sign-in failed.')
    }
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-dvh bg-gray-50 gap-6">
      <div className="flex flex-col items-center gap-4 bg-white border border-gray-200 rounded-lg shadow-sm px-10 py-8">
        <h1 className="text-2xl font-bold m-0">owlet</h1>
        <p className="text-sm text-gray-500 m-0">Your monthly review</p>
        <button
          onClick={handleSignIn}
          className="px-6 py-3 text-base cursor-pointer rounded-lg border border-gray-300 hover:bg-gray-50 active:bg-gray-100"
        >
          Sign in with Google
        </button>
        {error && <p className="text-red-600 text-sm">{error}</p>}
      </div>
    </div>
  )
}
