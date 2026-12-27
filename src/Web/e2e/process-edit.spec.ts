import { expect, test } from '@playwright/test'

test('saving a long form reveals the first invalid control and its error', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-1/processes/new')
  const editor = page.getByRole('dialog', { name: '工程の登録' })
  await editor.getByLabel('工程名').fill('組立')
  await editor.getByLabel('予定開始日').fill('2027-01-06')
  await editor.getByLabel('予定完了日').fill('2027-01-08')
  const type = editor.getByRole('button', { name: /工程種別/ })
  const assignment = editor
    .getByRole('group', { name: '資源割当' })
    .getByRole('checkbox')
    .first()
  await assignment.check()
  const save = editor.getByRole('button', { name: '保存', exact: true })
  await save.click()
  await expect(type).toBeFocused()
  await expect(type).toBeInViewport({ ratio: 1 })
  await expect(
    editor.getByText('入力してください', { exact: true }),
  ).toBeInViewport({ ratio: 1 })
  await expect(editor.getByRole('alert')).toContainText('工程種別')
  await expect(assignment).toBeChecked()
  await page.keyboard.press('Enter')
  await page.getByRole('option', { name: '作業', exact: true }).click()
  await expect(editor.getByRole('alert')).toHaveCount(0)
  await save.click()
  await expect(
    page.getByRole('heading', { name: '工程詳細', exact: true }).first(),
  ).toBeVisible()
})

test('100% stays open until completion and actual dates are confirmed', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/my-work')
  const row = page
    .getByRole('row')
    .filter({ hasText: '東工場 生産ライン更新' })
    .filter({ hasText: '組立' })
  const progress = page.getByLabel('進捗率（%）')
  await row.getByRole('button', { name: '組立' }).click()
  await progress.fill('100')
  await expect(page.getByText(/状態は「進行中」になります/)).toBeVisible()
  await page.getByRole('button', { name: '進捗のみ保存' }).click()
  await expect(row).toContainText('100.0%')
  await row.getByRole('button', { name: '組立' }).click()
  await page.getByRole('button', { name: '完了登録へ進む' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  await editor.getByLabel('実績開始日').fill('2026-11-10')
  await editor.getByLabel('実績終了日').fill('2026-11-13')
  await editor.getByRole('button', { name: '保存' }).click()
  await expect(editor).not.toBeVisible()
  await expect(row).toHaveCount(0)
  await page.reload()
  await expect(
    page.getByRole('row').filter({ hasText: '調達' }).first(),
  ).toBeVisible()
  await expect(row).toHaveCount(0)
  await page.goto('/projects/project-1/processes/process-1-3')
  await expect(page.getByText('完了', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('100.0%', { exact: true })).toBeVisible()
})

test('日程固定でも実績日を入力でき、完了日なしでは保存しない', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/my-work')
  const row = page
    .getByRole('row')
    .filter({ hasText: '東工場 生産ライン更新' })
    .filter({ hasText: '調達' })
  await row.getByRole('button', { name: '調達' }).click()
  await page.getByLabel('進捗率（%）').fill('100')
  await page.getByRole('button', { name: '完了登録へ進む' }).click()
  const editor = page.getByRole('dialog', { name: '工程の編集' })
  const save = editor.getByRole('button', { name: '保存', exact: true })
  await expect(editor.getByLabel('予定開始日')).toBeDisabled()
  await save.click()
  await expect(
    editor.getByText('完了にするには実績完了日を入力してください。', {
      exact: true,
    }),
  ).toBeInViewport()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/completion.png',
  })
  await editor.getByLabel('実績開始日').fill('2026-11-06')
  await editor.getByLabel('実績終了日').fill('2026-11-09')
  await save.click()
  await expect(editor).not.toBeVisible()
  await expect(row).toHaveCount(0)
})
