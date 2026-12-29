import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  connectAuthEmulator,
  getAuth,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)

const DEFAULT_AUTH_EMULATOR_URL = 'http://localhost:9099'

if (import.meta.env.VITE_USE_AUTH_EMULATOR === 'true') {
  const emulatorUrl = import.meta.env.VITE_AUTH_EMULATOR_URL || DEFAULT_AUTH_EMULATOR_URL
  connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true })
}

export async function signIn(): Promise<void> {
  if (import.meta.env.VITE_E2E === 'true') {
    await signInWithEmailAndPassword(
      auth,
      import.meta.env.VITE_E2E_TEST_EMAIL,
      import.meta.env.VITE_E2E_TEST_PASSWORD
    )
    return
  }
  await signInWithPopup(auth, new GoogleAuthProvider())
}
