import { useRef, useState } from 'react'
import type { NoteKind, NoteType } from './notes'

export interface SectionAdd {
  text: string
  kind: NoteKind | null
  sending: boolean
}

type AddInput = { type: NoteType; text: string; kind?: NoteKind }

const EMPTY: SectionAdd = { text: '', kind: null, sending: false }

async function attempt(add: () => Promise<void>): Promise<boolean> {
  try {
    await add()
    return true
  } catch {
    return false
  }
}

export function useSectionAdds(add: (input: AddInput) => Promise<void>) {
  const [adds, setAdds] = useState<Record<NoteType, SectionAdd>>({
    event: EMPTY,
    learn: EMPTY,
    next: EMPTY,
  })
  const inFlight = useRef<Set<NoteType>>(new Set())

  function update(type: NoteType, fields: Partial<SectionAdd>) {
    setAdds((current) => ({ ...current, [type]: { ...current[type], ...fields } }))
  }

  function clear(type: NoteType) {
    update(type, { text: '', kind: null })
  }

  async function submit(type: NoteType) {
    const { text, kind } = adds[type]
    const trimmed = text.trim()
    if (!trimmed || inFlight.current.has(type)) return
    inFlight.current.add(type)
    update(type, { sending: true })
    const sentKind = type === 'event' ? kind : null
    const added = await attempt(() =>
      add(sentKind ? { type, text: trimmed, kind: sentKind } : { type, text: trimmed })
    )
    inFlight.current.delete(type)
    setAdds((current) => {
      const now = current[type]
      if (!added) return { ...current, [type]: { ...now, sending: false } }
      return {
        ...current,
        [type]: {
          text: now.text === text ? '' : now.text,
          kind: now.kind === kind ? null : now.kind,
          sending: false,
        },
      }
    })
  }

  return { adds, update, clear, submit }
}
