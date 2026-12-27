import { expect, test } from '@playwright/test'

test('承認方針で承認者と代理を名前で選び、期間を指定してから保存する', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.goto('/admin?kind=approval')
  await page.getByRole('button', { name: '日程承認', exact: true }).click()
  const editor = page.getByRole('dialog').first()
  await editor.getByLabel('承認対象', { exact: true }).selectOption('schedule')
  const principal = editor.getByRole('combobox', {
    name: '承認者',
    exact: true,
  })
  await expect(principal).toHaveCount(1)
  await principal.fill('佐藤')
  await page.getByRole('option', { name: '佐藤 一郎' }).click()
  const delegate = editor.getByRole('combobox', { name: '代理', exact: true })
  await delegate.fill('Workspace')
  await page.getByRole('option', { name: 'Workspace User' }).click()
  const save = editor.getByRole('button', { name: '下書き保存' })
  await save.click()
  await expect(editor.getByText(/代理開始日と代理終了日/)).toBeVisible()
  await editor.getByLabel('代理開始日').fill('2026-12-10')
  await editor.getByLabel('代理終了日').fill('2026-12-15')
  await save.click()
  await expect(page.getByText('下書きを保存しました')).toBeVisible()
  await principal.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/approval-policy.png',
  })
  await page.reload()
  await page.getByRole('button', { name: '日程承認', exact: true }).click()
  await expect(principal).toHaveValue('佐藤 一郎')
  await expect(delegate).toHaveValue('Workspace User')
  await expect(editor.getByLabel('代理終了日')).toHaveValue('2026-12-15')
})
