import { expect, test } from '@playwright/test'

test('opens the contributing processes from the capacity timeline', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-2/capacity')
  await expect(page.getByLabel('開始日')).toHaveValue('2026-11-16')
  const cell = page.getByRole('button', {
    name: /作業班 2.*2026-11-16.*能力なし/,
  })
  await cell.click()
  const details = page.getByRole('dialog', { name: '寄与工程' })
  await expect(details.getByText('寄与工程数')).toBeVisible()
  await details.getByRole('button', { name: '閉じる' }).click()
  await expect(cell).toBeFocused()
  await cell.press('Enter')
  await details.getByRole('button', { name: 'PJ-2026-002-4' }).click()
  await expect(page).toHaveURL(/\/projects\/project-2\/processes\/process-2-4$/)
})

test('scrolls to dates outside the initial viewport with the resource label visible', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto('/projects/project-1/capacity')
  const timeline = page.getByRole('region', { name: '資源負荷' })
  await expect(timeline.getByText('作業班 1', { exact: true })).toBeVisible()
  const result = timeline.getByRole('button', {
    name: /作業班 1.*2026-11-16.*100%.*高負荷/,
  })
  await expect(result).not.toBeInViewport()
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  await expect(result).toBeInViewport()
  await expect(timeline.getByText('作業班 1', { exact: true })).toBeInViewport()
})
