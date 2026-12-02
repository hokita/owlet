import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const frontendDir = join(import.meta.dirname, '..')
const publicDir = join(frontendDir, 'public')

function readManifest() {
  return JSON.parse(readFileSync(join(publicDir, 'manifest.webmanifest'), 'utf8'))
}

describe('web app manifest', () => {
  it('opens owlet at / as a standalone app', () => {
    expect(readManifest()).toEqual({
      name: 'owlet',
      short_name: 'owlet',
      start_url: '/',
      scope: '/',
      display: 'standalone',
      background_color: '#ffffff',
      theme_color: '#ffffff',
      icons: [{ src: '/apple-touch-icon.png', sizes: '1024x1024', type: 'image/png' }],
    })
  })

  it('points only at icons that exist', () => {
    for (const icon of readManifest().icons as { src: string }[]) {
      expect(existsSync(join(publicDir, icon.src))).toBe(true)
    }
  })

  it('is linked from index.html next to the iOS tags', () => {
    const html = readFileSync(join(frontendDir, 'index.html'), 'utf8')
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
    expect(html).toContain('rel="apple-touch-icon"')
    expect(html).toContain('name="apple-mobile-web-app-title"')
  })
})
