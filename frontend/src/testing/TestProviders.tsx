import type { ReactNode } from 'react'
import GoalsProvider from '../GoalsProvider'
import NotesProvider from '../NotesProvider'

export default function TestProviders({ children }: { children: ReactNode }) {
  return (
    <GoalsProvider>
      <NotesProvider>{children}</NotesProvider>
    </GoalsProvider>
  )
}
