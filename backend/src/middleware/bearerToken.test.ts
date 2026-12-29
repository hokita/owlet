import { describe, expect, it } from 'vitest'
import { bearerToken } from './bearerToken'

describe('bearerToken', () => {
  it('reads the token after "Bearer "', () => {
    expect(bearerToken({ headers: { authorization: 'Bearer abc' } })).toBe('abc')
  })

  it('returns undefined without the header', () => {
    expect(bearerToken({ headers: {} })).toBeUndefined()
  })

  it('returns undefined for a Basic header', () => {
    expect(bearerToken({ headers: { authorization: 'Basic abc' } })).toBeUndefined()
  })
})
