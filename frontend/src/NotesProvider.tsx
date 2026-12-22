import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createNoteStores } from './notesStore'
import { NoteStoresContext } from './noteStoresContext'

export default function NotesProvider({ children }: { children: ReactNode }) {
  const [stores] = useState(createNoteStores)

  useEffect(
    () => () => {
      void stores.flushAll()
    },
    [stores]
  )

  return <NoteStoresContext.Provider value={stores}>{children}</NoteStoresContext.Provider>
}
