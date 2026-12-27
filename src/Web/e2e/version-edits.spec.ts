import { expect, test } from '@playwright/test'

test('説明を8回保存しても既定の版一覧を変えず、自動の記録から変更者と変更項目を確認できる', async ({
  page,
}) => {
  test.setTimeout(90_000)
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto('/projects/project-1/processes/process-1-3')
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  for (let i = 1; i <= 8; i++) {
    await page.getByRole('button', { name: '工程の編集' }).click()
    await editor.getByLabel('説明', { exact: true }).fill('確認した手順 ' + i)
    await editor.getByRole('button', { name: '保存', exact: true }).click()
    await expect(editor).not.toBeVisible()
  }
  await page.goto('/projects/project-1/versions')
  const rows = page.getByRole('table').locator('tbody tr')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText(['初期計画'])
  await page.screenshot({ path: folder + 'version-default.png' })
  const show = page.getByRole('checkbox', { name: '自動の記録も表示' })
  await show.click()
  await expect(show).toBeChecked()
  await expect(rows).toHaveCount(9)
  await expect(rows.first()).toContainText('Workspace User')
  await expect(rows.first()).toContainText('組立')
  await expect(rows.first()).toContainText('説明')
  await expect(rows.filter({ hasText: '英語名称' })).toHaveCount(0)
  await page.screenshot({ path: folder + 'version-edits.png' })
  await rows.first().getByRole('button', { name: '9', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '版の詳細' })
  await expect(detail).toContainText('Workspace User')
  await expect(detail).toContainText('組立')
  await expect(detail).toContainText('確認した手順 7')
  await expect(detail).toContainText('確認した手順 8')
  await page.screenshot({ path: folder + 'version-edit-detail.png' })
  await page.keyboard.press('Escape')
  await expect(detail).toBeHidden()
  await show.click()
  await expect(show).not.toBeChecked()
  await expect(rows).toHaveCount(1)
})
