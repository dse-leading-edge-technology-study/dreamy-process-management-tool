import { expect, test } from '@playwright/test'
import { join } from 'node:path'

for (const width of [1024, 1440]) {
  test(`keeps filters, clear and refresh aligned at ${width}px even with a reversed period`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 749 })
    await page.goto('/cross-projects/process-types')
    const startDate = page.getByLabel('期間開始', { exact: true })
    const endDate = page.getByLabel('期間終了', { exact: true })
    const clearButton = page.getByRole('button', { name: '条件を解除' })
    const refresh = page.getByRole('button', {
      name: '最新の情報に更新',
      exact: true,
    })
    const timestamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
    const screenshotFolder = join(
      'screenshots',
      `${timestamp.slice(0, 8)}-${timestamp.slice(8)}-cross-process-reversed-period-${width}`,
    )

    async function expectAligned() {
      const controls = [
        page.getByLabel('工程種別', { exact: true }),
        page.getByLabel('案件状態', { exact: true }),
        startDate,
        endDate,
        clearButton,
        refresh,
      ]
      const boxes = await Promise.all(
        controls.map((control) =>
          control.evaluate((element) => {
            const { x, y, right } = element.getBoundingClientRect()
            return { x, y, right }
          }),
        ),
      )
      expect(boxes[2].right - boxes[2].x).toBe(boxes[3].right - boxes[3].x)
      let right = 0
      for (const box of boxes) {
        expect(box.y).toBe(boxes[0].y)
        expect(box.x).toBeGreaterThanOrEqual(right)
        right = box.right
      }
      expect(right).toBeLessThanOrEqual(width)
    }

    await startDate.fill('2027-02-01')
    await expect(clearButton).toBeVisible()
    await expectAligned()
    await endDate.fill('2027-01-31')
    const reversedError = page.getByText('終了日は開始日以降にしてください', {
      exact: true,
    })
    await expect(reversedError).toBeVisible()
    await page.screenshot({
      path: join(screenshotFolder, '01-reversed-period.png'),
    })
    await expectAligned()
    expect(
      await reversedError.evaluate(
        (element) => element.getBoundingClientRect().height,
      ),
    ).toBeLessThanOrEqual(20)
  })
}

test('wraps long invalid-date feedback within the end-date field', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/cross-projects/process-types')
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
