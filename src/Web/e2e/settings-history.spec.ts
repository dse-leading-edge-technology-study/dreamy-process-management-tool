import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('権限の変更者・日時・前後の値を設定別と全体の履歴に表示し、絞り込んだ結果を出力する', async ({
  page,
}, info) => {
  test.slow()
  const folder =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.setViewportSize({ width: 1440, height: 860 })
  await page.goto('/admin?kind=role')
  await page.getByRole('button', { name: '社員', exact: true }).click()
  const editor = page.getByRole('dialog', { name: '編集', exact: true })
  const permission = editor.getByLabel('承認', { exact: true })
  await expect(permission).toHaveValue('false')
  await permission.selectOption('true')
  await editor.getByRole('button', { name: '下書き保存', exact: true }).click()
  await expect(editor.getByText('下書きを保存しました')).toBeVisible()
  await editor.getByRole('button', { name: 'この設定の変更履歴' }).click()
  const specific = page.getByRole('dialog', { name: 'この設定の変更履歴' })
  await expect(specific).toContainText('Workspace User')
  await expect(specific).toContainText('承認')
  await expect(specific).toContainText('いいえ → はい')
  await expect(specific.locator('time')).toHaveAttribute(
    'datetime',
    /^\d{4}-\d{2}-\d{2}T/,
  )
  await expect(
    specific.getByRole('button', { name: /削除|編集|保存/ }),
  ).toHaveCount(0)
  await page.screenshot({ path: folder + 'audit-role.png' })
  await page.keyboard.press('Escape')
  await expect(specific).toBeHidden()
  await editor.getByText('閉じる', { exact: true }).click()
  await page.reload()
  await page
    .getByRole('button', { name: '設定・権限の変更履歴', exact: true })
    .click()
  const all = page.getByRole('dialog', { name: '設定・権限の変更履歴' })
  const actor = all.getByLabel('変更者', { exact: true })
  await actor.fill('unknown')
  await expect(all).toContainText('該当する変更はありません')
  const output = all.getByRole('button', { name: 'Excel に出力' })
  await expect(output).toBeDisabled()
  await actor.fill('workspace')
  const start = all.getByLabel('期間開始')
  const end = all.getByLabel('期間終了')
  await start.fill('2099-01-01')
  await expect(all).toContainText('該当する変更はありません')
  await end.fill('2001-03-06')
  await expect(end).toHaveAttribute('aria-invalid', 'true')
  await expect(output).toBeDisabled()
  await start.clear()
  await expect(all).toContainText('該当する変更はありません')
  await end.clear()
  await all.getByLabel('対象の種類').selectOption('role')
  await expect(all).toContainText('社員')
  await expect(all).toContainText('いいえ → はい')
  await page.screenshot({ path: folder + 'audit-filtered.png' })
  const event = page.waitForEvent('download')
  await output.click()
  const download = await event
  const file = info.outputPath('settings-history.xlsx')
  await download.saveAs(file)
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  await book.xlsx.load(new Uint8Array(await readFile(file)).buffer)
  const sheet = book.worksheets[0]
  const rows: string[][] = []
  sheet.eachRow((row) => rows.push((row.values as string[]).slice(1)))
  expect(rows[0]).toEqual([
    '変更日時',
    '変更者',
    '対象の種類',
    '対象',
    '操作',
    '項目',
    '変更前',
    '変更後',
  ])
  expect(
    rows.some(
      (row) =>
        row[1] === 'Workspace User' &&
        row[5] === '承認' &&
        row[6] === 'いいえ' &&
        row[7] === 'はい',
    ),
  ).toBe(true)
  expect(rows.slice(1).every((row) => row[2] === 'ロール')).toBe(true)
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  await page.setViewportSize({ width: 1024, height: 640 })
  await page.goto('/admin?kind=role')
  await page
    .getByRole('button', { name: 'Settings and permissions history' })
    .click()
  const english = page.getByRole('dialog', {
    name: 'Settings and permissions history',
  })
  await expect(english).toContainText('No → Yes')
  await expect(english).toContainText('Employee')
  await page.screenshot({ path: folder + 'audit-en.png' })
})
