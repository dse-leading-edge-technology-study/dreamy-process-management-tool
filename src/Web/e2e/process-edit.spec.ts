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
