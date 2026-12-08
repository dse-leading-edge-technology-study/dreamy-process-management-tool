import { expect, test } from '@playwright/test'
import { join } from 'node:path'

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/cross-projects/process-types')
})

test('keeps the clear action aligned with inputs when the period is reversed', async ({
  page,
}) => {
  const startDate = page.getByLabel('期間開始', { exact: true })
  const endDate = page.getByLabel('期間終了', { exact: true })
  const clearButton = page.getByRole('button', { name: '条件を解除' })
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const screenshotFolder = join(
    'screenshots',
    `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-cross-process-reversed-period`,
  )

  await startDate.fill('2027-02-01')
  await endDate.fill('2027-01-31')
  await expect(
    page.getByText('終了日は開始日以降にしてください', { exact: true }),
  ).toBeVisible()
  await expect(clearButton).toBeVisible()
  await page.screenshot({
    path: join(screenshotFolder, '01-reversed-period.png'),
  })

  const [startDateBox, endDateBox, clearButtonBox] = await Promise.all([
    startDate.boundingBox(),
    endDate.boundingBox(),
    clearButton.boundingBox(),
  ])
  if (!startDateBox || !endDateBox || !clearButtonBox) {
    throw new Error('Date filters or clear button are not visible')
  }
  expect(startDateBox.y).toBe(endDateBox.y)
  expect(clearButtonBox.y).toBe(endDateBox.y)

  const reversedErrorLayout = await page
    .getByText('終了日は開始日以降にしてください', { exact: true })
    .evaluate((element) => ({
      height: element.getBoundingClientRect().height,
    }))
  expect(reversedErrorLayout.height).toBeLessThanOrEqual(20)
})

test('wraps long invalid-date feedback within the end-date field', async ({
  page,
}) => {
  const startDate = page.getByLabel('期間開始', { exact: true })
  const endDate = page.getByLabel('期間終了', { exact: true })
  const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  const screenshotFolder = join(
    'screenshots',
    `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-cross-process-invalid-date`,
  )
  await startDate.fill('2027-02-01')
  await endDate.fill('bad')
  const invalidDateError = page.getByText(
    '日付を yyyy-MM-dd の形式で正しく入力してください',
    { exact: true },
  )
  await expect(invalidDateError).toBeVisible()
  await page.screenshot({
    path: join(screenshotFolder, '01-invalid-date.png'),
  })

  const invalidErrorLayout = await invalidDateError.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }))
  expect(invalidErrorLayout.scrollWidth).toBeLessThanOrEqual(
    invalidErrorLayout.clientWidth,
  )
})
