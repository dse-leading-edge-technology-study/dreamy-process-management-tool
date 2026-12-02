import { expect, test } from '@playwright/test'

test('opens the contributing processes from the capacity timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-2/capacity')
  await expect(page.getByLabel('開始日')).toHaveValue('2026-11-16')
  const cell = page.getByRole('button', { name: /作業班 2.*能力なし/ }).last()
  await cell.click()
  const details = page.getByRole('dialog', { name: '寄与工程' })
  await expect(details.getByText('寄与工程数')).toBeVisible()
  await details.getByRole('button', { name: '閉じる' }).click()
  await expect(cell).toBeFocused()
  await cell.press('Enter')
  await details.getByRole('row', { name: /PJ-2026-002-4/ }).click()
  await expect(page).toHaveURL(/\/projects\/project-2\/processes\/process-2-4$/)
})
