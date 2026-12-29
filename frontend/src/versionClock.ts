export interface Write {
  version: number
  previous: number | undefined
}

export interface VersionClock {
  now(): number
  stamp(id: string): number
  isNewest(id: string, version: number): boolean
  begin(id: string): Write
  retract(id: string, write: Write): void
  observe(id: string, version: number): void
}

export function createVersionClock(): VersionClock {
  const versions = new Map<string, number>()
  let clock = 0

  function now(): number {
    clock += 1
    return clock
  }

  function stamp(id: string): number {
    const version = now()
    versions.set(id, version)
    return version
  }

  function isNewest(id: string, version: number): boolean {
    return (versions.get(id) ?? 0) <= version
  }

  function begin(id: string): Write {
    const previous = versions.get(id)
    return { version: stamp(id), previous }
  }

  function retract(id: string, write: Write): void {
    if (!isNewest(id, write.version)) return
    if (write.previous === undefined) versions.delete(id)
    else versions.set(id, write.previous)
  }

  function observe(id: string, version: number): void {
    versions.set(id, version)
  }

  return { now, stamp, isNewest, begin, retract, observe }
}
