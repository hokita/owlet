import { describe, expect, it } from 'vitest'
import { createVersionClock } from './versionClock'

describe('createVersionClock', () => {
  it('a later stamp makes an earlier version stale', () => {
    const clock = createVersionClock()
    const v1 = clock.stamp('a')
    expect(clock.isNewest('a', v1)).toBe(true)
    clock.stamp('a')
    expect(clock.isNewest('a', v1)).toBe(false)
  })

  it('an id never stamped is newest for any version', () => {
    const clock = createVersionClock()
    clock.stamp('b')
    expect(clock.isNewest('a', 0)).toBe(true)
    expect(clock.isNewest('a', clock.now())).toBe(true)
  })

  it('now moves past every stamp so far', () => {
    const clock = createVersionClock()
    const stamped = clock.stamp('a')
    const since = clock.now()
    expect(since).toBeGreaterThan(stamped)
    expect(clock.isNewest('a', since)).toBe(true)
    clock.stamp('a')
    expect(clock.isNewest('a', since)).toBe(false)
  })

  it('observe records a seen version without moving the clock', () => {
    const clock = createVersionClock()
    const since = clock.now()
    const write = clock.begin('a')
    clock.observe('a', since)
    expect(clock.isNewest('a', since)).toBe(true)
    expect(clock.isNewest('a', since - 1)).toBe(false)
    expect(clock.now()).toBe(write.version + 1)
  })

  it('retract restores the previous version', () => {
    const clock = createVersionClock()
    const v1 = clock.stamp('a')
    const write = clock.begin('a')
    expect(write.previous).toBe(v1)
    expect(clock.isNewest('a', v1)).toBe(false)
    clock.retract('a', write)
    expect(clock.isNewest('a', v1)).toBe(true)
  })

  it('retract of a first write forgets the id', () => {
    const clock = createVersionClock()
    const write = clock.begin('a')
    expect(write.previous).toBeUndefined()
    clock.retract('a', write)
    expect(clock.isNewest('a', 0)).toBe(true)
  })

  it('retract does nothing when a newer write exists', () => {
    const clock = createVersionClock()
    const write = clock.begin('a')
    const newer = clock.stamp('a')
    clock.retract('a', write)
    expect(clock.isNewest('a', write.version)).toBe(false)
    expect(clock.isNewest('a', newer)).toBe(true)
  })
})
