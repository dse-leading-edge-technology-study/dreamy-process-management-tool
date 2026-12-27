import { expect, test, type Page } from '@playwright/test'
async function edit(page: Page) {
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/projects/project-1/processes/process-1-3')
  await page.getByRole('button', { name: '工程の編集' }).click()
  const dialog = page.getByRole('dialog', { name: '工程の編集' })
  await expect(dialog.getByLabel('工程名')).toBeVisible()
  return dialog
}
test('別タブで保存した進捗と計画工数を取り込み、入力中の工程名を保持する', async ({
  page,
  context,
}) => {
  const first = await edit(page)
  await first.getByLabel('工程名').fill('組立（現場）')
  const other = await context.newPage()
  const second = await edit(other)
  await second.getByLabel('計画工数').fill('42')
  await second.getByLabel(/進捗/).first().fill('35')
  await second.getByRole('button', { name: '保存', exact: true }).click()
  await expect(second).not.toBeVisible()
  await other.close()
  const save = first.getByRole('button', { name: '保存', exact: true })
  await save.click()
  const table = first.getByRole('table')
  await expect(table.getByText('42', { exact: true })).toBeAttached()
  await table.scrollIntoViewIfNeeded()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/edit-conflict.png',
  })
  await first
    .getByRole('button', { name: '最新の情報に更新', exact: true })
    .click()
  await expect(first.getByLabel('計画工数')).toHaveValue('42')
  await expect(first.getByLabel('工程名')).toHaveValue('組立（現場）')
  await save.click()
  await expect(first).not.toBeVisible()
  const persisted = await edit(page)
  await expect(persisted.getByLabel('工程名')).toHaveValue('組立（現場）')
  await expect(persisted.getByLabel('計画工数')).toHaveValue('42')
  await expect(persisted.getByLabel(/進捗/).first()).toHaveValue('35')
})
