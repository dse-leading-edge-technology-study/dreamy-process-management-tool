import { expect, test } from '@playwright/test'

for (const width of [1024, 1280, 1440]) {
  test(`schedule comparison keeps all rows accessible at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 1024 ? 768 : 749 })
    await page.goto('/projects/project-1/processes')
    await page.getByRole('checkbox', { name: /引渡しを選択$/ }).check()
    await page.locator('summary', { hasText: /^表示$/ }).click()
    await page.getByRole('button', { name: '日程変更案', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '変更プレビュー・申請' })
    await dialog.getByRole('spinbutton', { name: '移動日数' }).fill('2')
    await dialog.getByRole('textbox', { name: '変更理由' }).fill('日程の確認')
    await dialog.getByRole('button', { name: '再プレビュー' }).click()
    const table = dialog.getByRole('table').filter({ hasText: '引渡し' })
    await expect(table.getByRole('row')).toHaveCount(2)
    await table.scrollIntoViewIfNeeded()
    await expect(table).toBeInViewport({ ratio: 0.99 })
    await expect(
      dialog.getByRole('button', { name: '確定・申請' }),
    ).toBeInViewport()
  })
}
