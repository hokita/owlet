import type { Locator } from '@playwright/test'

export async function deleteRow(deleteButton: Locator) {
  await deleteButton.locator('xpath=ancestor::li[1]').hover()
  await deleteButton.click()
}
