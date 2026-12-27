import { expect, test } from '@playwright/test'

test('工程一覧から削除済みを探し、再読込後に復元する', async ({ page }) => {
  test.setTimeout(60000)
  const url = '/projects/project-1/processes?from=2026-11-01&to=2026-11-30'
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.goto(url)
  const process = page.getByRole('button', {
    name: 'PJ-2026-001-4',
    exact: true,
  })
  await process.click({ button: 'right' })
  await page.getByRole('menuitem', { name: '削除' }).click()
  const confirm = page.getByRole('dialog', { name: '工程を削除しますか？' })
  await confirm.getByRole('button', { name: '削除', exact: true }).click()
  await expect(confirm).toBeHidden()
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'PJ-2026-001-3', exact: true }),
  ).toBeVisible()
  await expect(process).toHaveCount(0)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page
    .locator('summary')
    .filter({ hasText: /^表示$/ })
    .click()
  await page.getByRole('button', { name: '削除済みを表示' }).click()
  const deleted = page.getByRole('dialog', { name: '削除済みの工程' })
  await deleted.getByLabel('工程番号・工程名で検索').fill('試験')
  const restore = deleted.getByRole('button', { name: /試験 を復元/ })
  await expect(restore).toBeInViewport()
  await page.screenshot({
    path:
      '../../screenshots/' +
      new Date().toISOString().slice(0, 10) +
      '/deleted-processes.png',
  })
  await restore.click()
  await page
    .getByRole('dialog', { name: '工程を復元しますか？' })
    .getByRole('button', { name: '復元' })
    .click()
  await expect(deleted.getByText(/復元しました/)).toBeVisible()
  await expect(restore).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(process).toBeVisible()
  await page.reload()
  await expect(process).toBeVisible()
})
