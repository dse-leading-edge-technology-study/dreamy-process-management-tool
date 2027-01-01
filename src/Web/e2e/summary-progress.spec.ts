import { expect, test } from '@playwright/test'

test('進捗を一覧・基本情報・概要でそろえ、未完了の遅れだけを要確認に出す', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 850 })
  await page.clock.setFixedTime(new Date('2026-11-18T06:00:00Z'))
  await page.goto('/projects')
  const west = page.getByRole('row').filter({ hasText: '西工場 搬送設備増設' })
  const east = page
    .getByRole('row')
    .filter({ hasText: '東工場 生産ライン更新' })
  await expect(west).toContainText(/\d+\.\d+%/, { timeout: 15000 })
  const progress = (await west.innerText()).match(/\d+\.\d+%/)![0]
  expect(progress).not.toBe('20.0%')
  await expect(east).not.toContainText('42.0%')
  await expect(east.getByTitle(/集計できません/)).toHaveText('—')
  const path =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.screenshot({ path: path + 'progress-list.png' })
  await west.getByRole('button', { name: /基本情報を編集/ }).click()
  const field = page.getByLabel('進捗（工程から集計）')
  await expect(field).toBeDisabled()
  await expect(field).toHaveValue(progress)
  await page.keyboard.press('Escape')
  await west
    .getByRole('link', { name: '西工場 搬送設備増設', exact: true })
    .click()
  await expect(
    page
      .getByText('進捗', { exact: true })
      .locator('xpath=following-sibling::dd'),
  ).toContainText(progress.replace('%', ' %'))
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1')
  const warnings = page.getByRole('table', { name: '要確認' })
  await expect(warnings.getByRole('link', { name: /試験/ })).toBeVisible()
  await expect(warnings.getByRole('link', { name: /引渡し/ })).toHaveCount(0)
  await warnings.scrollIntoViewIfNeeded()
  await page.screenshot({ path: path + 'summary-warnings.png' })
})

test('遅れが解消した警告を自動で閉じるか選べる', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 824 })
  await page.goto('/admin?kind=alert-rule')
  await page.getByRole('button', { name: '納期警告', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  const option = editor.getByLabel('遅れが解消した警告')
  await expect(option).toHaveValue('auto-resolve')
  await option.selectOption('manual-resolve')
  await expect(option.locator('option:checked')).toHaveText(
    '担当者が閉じるまで残す',
  )
  await option.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/delay-resolution.png',
  })
  await editor.getByRole('button', { name: '下書き保存' }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
})

test('概要の一覧と要確認から同じ遅延工程を開ける', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T03:00:00Z'))
  await page.goto('/projects/project-4')
  const detail = '/projects/project-4/processes/process-1x-2'
  const list = page.getByRole('table', { name: '工程一覧', exact: true })
  const warning = page.getByRole('table', { name: '要確認', exact: true })
  await expect(
    list.getByRole('link', { name: '詳細設計', exact: true }),
  ).toHaveAttribute('href', detail)
  const target = warning.getByRole('link', {
    name: 'PJ-2026-004-2 詳細設計',
    exact: true,
  })
  await expect(target).toHaveAttribute('href', detail)
  await target.click()
  await expect(page).toHaveURL(detail)
  await expect(
    page.getByRole('heading', { name: '工程詳細', exact: true }).first(),
  ).toBeVisible()
})
