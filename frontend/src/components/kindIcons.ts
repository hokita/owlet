import { Briefcase, FerrisWheel, Laptop, Palette, PartyPopper, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { NoteKind } from '../notes'

export const KIND_ICONS: Record<NoteKind, LucideIcon> = {
  party: PartyPopper,
  work: Briefcase,
  family: Users,
  outing: FerrisWheel,
  personal: Palette,
  dev: Laptop,
}
