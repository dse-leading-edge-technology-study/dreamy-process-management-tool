import { expect, test } from '@playwright/test'

test('工程一覧と取込・出力の両方で絞り込み・ソート・表示列を引き継ぐ', async ({
  page,
}) => {
  test.setTimeout(100000)
  page.setDefaultTimeout(15000)
  await page.setViewportSize({ width: 1440, height: 840 })
  const path =
    '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
  await page.goto(
    '/projects/project-4/processes?q=' + encodeURIComponent('作業 2-1'),
  )
  await page
    .getByRole('button', { name: '検索・表示設定', exact: true })
    .click()
  const search = page.getByRole('dialog', { name: '検索・表示設定' })
  await search.getByRole('button', { name: /並び順$/ }).click()
  await page.getByRole('option', { name: '工程番号', exact: true }).click()
  await search.getByRole('button', { name: /方向$/ }).click()
  await page.getByRole('option', { name: '降順', exact: true }).click()
  await search.getByRole('checkbox', { name: '進捗', exact: true }).uncheck()
  await search.getByRole('checkbox', { name: '計画工数', exact: true }).check()
  await search.getByRole('button', { name: '適用', exact: true }).click()
  const table = page
    .getByRole('region', { name: '工程一覧のみ', exact: true })
    .getByRole('table')
  await expect(table.getByRole('row')).toHaveCount(7, { timeout: 15000 })
  const rows = await table.locator('tbody tr').evaluateAll((rows) =>
    rows.map((row) =>
      Array.from(row.querySelectorAll('td'))
        .slice(1, -1)
        .map((cell) => cell.textContent?.trim()),
    ),
  )
  expect(rows).toHaveLength(6)
  expect(rows[0][0]).toContain('-6-2-1')
  await page.screenshot({ path: path + 'filtered-list.png' })
  await page.getByRole('button', { name: 'Excel に出力', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '出力条件' })
  await expect(dialog.getByLabel('検索', { exact: true })).toHaveValue(
    '作業 2-1',
  )
  await expect(dialog).toContainText('現在の表示列')
  await expect(dialog).toContainText('工程番号 (降順)')
  await page.screenshot({ path: path + 'view-export.png' })
  await dialog.getByRole('button', { name: '出力を開始' }).click()
  await expect(dialog).toContainText(/出力が完了しました.*6 件/, {
    timeout: 30000,
  })
  const pending = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'ダウンロード' }).click()
  const file = await pending
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(await file.path())
  const sheet = workbook.getWorksheet('process-view')!
  expect(sheet.rowCount).toBe(8)
  expect(sheet.columnCount).toBe(6)
  const values = (index: number) =>
    Array.from(
      { length: sheet.columnCount },
      (_, i) => sheet.getCell(index, i + 1).value,
    )
  expect(values(1)).toEqual([
    'code',
    'name',
    'status',
    'startDate',
    'endDate',
    'effort',
  ])
  expect(values(2)).toEqual([
    '工程番号',
    '工程名',
    '状態',
    '予定開始日',
    '予定完了日',
    '計画工数',
  ])
  for (const [index, row] of rows.entries())
    expect(values(index + 3)).toEqual(row)
  await dialog.getByRole('button', { name: '戻る', exact: true }).click()
  await page.getByRole('link', { name: '取込・出力', exact: true }).click()
  await expect(page).toHaveURL(/\/jobs\?projectId=project-4$/)
  await page.getByRole('button', { name: '出力条件' }).click()
  await expect(dialog.getByLabel('検索', { exact: true })).toHaveValue(
    '作業 2-1',
  )
  await expect(dialog).toContainText('工程番号 (降順)')
  await expect(dialog).toContainText('現在の表示列')
  await expect(dialog).toContainText('計画工数')
  await expect(dialog).not.toContainText('進捗')
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.screenshot({ path: path + 'inherited-view.png' })
  await dialog.getByRole('button', { name: /案件$/ }).click()
  await page.getByRole('option', { name: /東工場 生産ライン更新/ }).click()
  await expect(dialog.getByLabel('検索', { exact: true })).toHaveValue('')
  await expect(dialog).not.toContainText('現在の表示列')
})

test('未読込のページも出力し、工程の条件を別の案件や画面に持ち越さない', async ({
  page,
}) => {
  test.setTimeout(90000)
  page.setDefaultTimeout(15000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/projects/project-4/processes')
  await page.getByRole('button', { name: 'Excel に出力' }).click()
  const dialog = page.getByRole('dialog', { name: '出力条件' })
  await dialog.getByRole('button', { name: '出力を開始' }).click()
  await expect(dialog).toContainText(/出力が完了しました.*186 件/, {
    timeout: 30000,
  })
  await dialog.getByRole('button', { name: '戻る', exact: true }).click()
  const filters = encodeURIComponent(
    JSON.stringify([{ field: 'status', operator: 'eq', value: 'completed' }]),
  )
  await page.goto(
    '/projects/project-4/processes?conditions=' +
      filters +
      '&q=' +
      encodeURIComponent('作業 2-1'),
  )
  await page.getByRole('button', { name: 'Excel に出力' }).click()
  await expect(dialog.getByRole('button', { name: /状態$/ })).toContainText(
    '完了',
  )
  await dialog.getByRole('button', { name: '出力を開始' }).click()
  await expect(dialog).toContainText(/出力が完了しました.*2 件/, {
    timeout: 30000,
  })
  await dialog.getByRole('button', { name: '戻る', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 840 })
  await page.getByRole('link', { name: '概要', exact: true }).click()
  await page.getByRole('link', { name: '取込・出力', exact: true }).click()
  await page.getByRole('button', { name: '出力条件' }).click()
  await expect(dialog.getByLabel('検索', { exact: true })).toHaveValue('')
  await expect(dialog).not.toContainText('現在の表示列')
})
