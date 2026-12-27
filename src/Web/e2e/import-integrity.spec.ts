import { expect, test, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'
test.setTimeout(60000)
async function preview(
  page: Page,
  fields: string[],
  values: (string | number | boolean | null)[][],
  locale: 'ja' | 'en' = 'ja',
) {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.addWorksheet('metadata').addRow(['templateVersion', '1'])
  const sheet = workbook.addWorksheet('processes')
  sheet.addRow(fields).hidden = true
  sheet.addRow(fields)
  for (const row of values) sheet.addRow(row)
  await page.goto('/jobs?projectId=project-1')
  const english = locale === 'en'
  const title = english ? 'New import' : '新規取込'
  await page.getByRole('button', { name: title, exact: true }).click()
  const upload = page.getByRole('dialog', { name: title })
  await upload
    .getByLabel(english ? 'Import file (.xlsx)' : '取込ファイル（.xlsx）')
    .setInputFiles({
      name: '工程の変更.xlsx',
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    })
  await upload
    .getByRole('button', {
      name: english ? 'Upload and validate' : 'アップロード・検証',
    })
    .click()
  return page.getByRole('dialog', {
    name: english ? 'Import preview' : '取込プレビュー',
  })
}

test('別の工程に参照された行の削除を確定前に止め、Excelの行番号と項目を表示する', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  const dialog = await preview(
    page,
    ['id', 'version', 'action', 'name', 'code'],
    [['process-1-4', 1, 'delete', '試験', 'PJ-2026-001-4']],
  )
  const row = dialog.getByRole('row').filter({ hasText: 'process-1-4' })
  await expect(row.getByRole('cell', { name: '3', exact: true })).toBeVisible()
  await expect(row).toContainText(
    '操作: 下位工程や後続工程などの参照を解除してから削除してください',
  )
  await expect(
    dialog.getByRole('button', { name: '確定・申請' }),
  ).toBeDisabled()
  const action = row.getByRole('cell', { name: '削除', exact: true })
  await expect(action).toHaveCSS('white-space', 'nowrap')
  await expect(row.getByText(/操作: 下位工程/)).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: folder + 'import-delete-blocked.png' })
})

test('Excelから変更と追加をまとめて反映し、工程一覧で名前と進捗を確認できる', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 749 })
  const dialog = await preview(
    page,
    [
      'id',
      'version',
      'action',
      'name',
      'code',
      'startDate',
      'endDate',
      'progress',
      'status',
      'parentId',
      'dependencies',
      'milestone',
    ],
    [
      [
        'process-1-3',
        1,
        'update',
        'Excel 組立',
        'PJ-2026-001-3',
        '2026-11-10',
        '2026-11-13',
        80,
        'in-progress',
        'process-1-1',
        '["process-1-2"]',
        false,
      ],
      [
        null,
        null,
        'create',
        'Excel 検査',
        'XL-9',
        '2026-11-14',
        '2026-11-17',
        50,
        'in-progress',
        'process-1-1',
        '["process-1-3"]',
        true,
      ],
    ],
  )
  await expect(dialog).toContainText('検証済み: 2')
  await dialog.getByRole('button', { name: '確定・申請' }).click()
  await expect(dialog).toContainText('反映済み: 2')
  await page.goto('/projects/project-1/processes?q=Excel')
  const rows = page.locator('main tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.filter({ hasText: 'Excel 組立' })).toContainText('80.0%')
  await expect(rows.filter({ hasText: 'Excel 検査' })).toContainText('50.0%')
  await page.screenshot({ path: folder + 'import-applied.png' })
  await page.goto('/my-work')
  const assignment = page
    .getByRole('row')
    .filter({ hasText: '東工場 生産ライン更新' })
    .filter({ hasText: 'Excel 組立' })
  await expect(
    assignment.getByRole('button', { name: 'Excel 組立', exact: true }),
  ).toBeVisible()
  await expect(assignment).toContainText('80.0%')
  await page.screenshot({ path: folder + 'import-my-work.png' })
})

test('読取専用の列を変えた行は英語表示でも確定前に行と項目を示す', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  const dialog = await preview(
    page,
    [
      'id',
      'version',
      'action',
      'name',
      'code',
      'startDate',
      'endDate',
      'source',
    ],
    [
      [
        'process-1-3',
        1,
        'update',
        'Assembly',
        'PJ-2026-001-3',
        '2026-11-10',
        '2026-11-13',
        'generated',
      ],
    ],
    'en',
  )
  const row = dialog.getByRole('row').filter({ hasText: 'process-1-3' })
  await expect(row.getByRole('cell', { name: '3', exact: true })).toBeVisible()
  await expect(
    row.getByText('Source: This field cannot be changed by import'),
  ).toBeInViewport({ ratio: 1 })
  await expect(
    dialog.getByRole('button', { name: 'Apply / request approval' }),
  ).toBeDisabled()
  await page.screenshot({ path: folder + 'import-readonly-en.png' })
})
