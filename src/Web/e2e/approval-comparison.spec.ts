import { expect, test } from '@playwright/test'

test('shows the effective resource change once, with both values in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/resources')
  await page.getByRole('button', { name: '作業班 3', exact: true }).click()
  await page.getByRole('button', { name: '編集', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '編集' })
  await editor.getByLabel('有効工数').fill('8')
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await editor.getByRole('button', { name: '試算', exact: true }).click()
  const trial = page.getByRole('dialog', { name: '試算' })
  await trial.getByRole('button', { name: '試算を実行' }).click()
  await expect(trial.getByText('エラーなし')).toBeVisible()
  await trial.locator('footer').getByRole('button', { name: '閉じる' }).click()
  await editor.getByRole('button', { name: '利用開始を申請' }).click()
  const request = page.getByRole('dialog', { name: '利用開始を申請' })
  await request.getByLabel('申請理由').fill('有効工数を8時間に変更')
  await request.getByRole('button', { name: '申請を送信' }).click()
  await expect(request).toBeHidden()
  await page.goto('/approvals')
  await page.getByRole('button', { name: '有効工数を8時間に変更' }).click()
  const table = page.getByRole('dialog').getByRole('table')
  await expect(table.getByRole('cell')).toHaveText([
    '作業班 3',
    '有効工数',
    '未設定',
    '8 h',
  ])
  for (const width of [1440, 1024]) {
    await page.setViewportSize({ width, height: 768 })
    await expect
      .poll(() =>
        table.evaluate((element) => {
          const viewport = element.parentElement!
          return viewport.scrollWidth - viewport.clientWidth
        }),
      )
      .toBeLessThanOrEqual(1)
  }
})
