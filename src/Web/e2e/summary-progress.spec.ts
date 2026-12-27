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
  await west.getByRole('link').click()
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
