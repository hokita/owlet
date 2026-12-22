import { createContext, useContext } from 'react'
import type { NoteStores } from './notesStore'

export const NoteStoresContext = createContext<NoteStores | null>(null)

export function useNoteStores(): NoteStores {
  const stores = useContext(NoteStoresContext)
  if (!stores) throw new Error('useNoteStores must be used inside a NotesProvider')
  return stores
}
