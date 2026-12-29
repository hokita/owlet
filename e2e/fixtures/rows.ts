import type { Locator } from '@playwright/test'

export async function boxOf(
  locator: Locator
): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox()
  if (!box) throw new Error(`No bounding box for ${locator}`)
  return box
}

export async function deleteRow(deleteButton: Locator) {
  await deleteButton.locator('xpath=ancestor::li[1]').hover()
  await deleteButton.click()
}
