import { expect, type Page } from '@playwright/test'

type NoteType = 'event' | 'learn' | 'next'

const SECTIONS: Record<NoteType, { title: string; addLabel: string }> = {
  event: { title: 'Events', addLabel: 'Add event' },
  learn: { title: 'Learned', addLabel: 'Add learning' },
  next: { title: 'Next steps', addLabel: 'Add next step' },
}

export function noteSection(page: Page, type: NoteType) {
  return page.getByRole('region', { name: SECTIONS[type].title })
}

export async function openAddRow(page: Page, type: NoteType) {
  const section = noteSection(page, type)
  const input = section.getByRole('textbox', { name: 'New note' })
  if ((await input.count()) === 0) {
    await section.getByRole('button', { name: SECTIONS[type].addLabel }).click()
  }
  await expect(input).toBeFocused()
  return input
}

export async function addNote(page: Page, type: NoteType, text: string, kind?: string) {
  const input = await openAddRow(page, type)
  if (kind) await page.getByRole('button', { name: kind, exact: true }).click()
  await input.fill(text)
  await noteSection(page, type).getByRole('button', { name: 'Add note' }).click()
  await expect(page.getByRole('button', { name: `Edit "${text}"` })).toBeVisible()
}

export async function saveEdit(page: Page) {
  const saved = page.waitForResponse((res) => res.request().method() === 'PATCH')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await saved).ok()).toBe(true)
}
