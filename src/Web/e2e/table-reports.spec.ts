import { expect, test, type Locator, type Page } from '@playwright/test'

const folder =
  '../../screenshots/' + new Date().toISOString().slice(0, 10) + '/'

async function download(
  page: Page,
  name: string,
  scope: Locator = page.locator('main'),
  timeout = 25000,
) {
  const excel = scope.getByRole('button', {
    name: /Excel に出力|Export to Excel/,
  })
  await expect(excel).toBeEnabled()
  await excel.focus()
  const pending = page.waitForEvent('download', { timeout })
  await excel.press('Enter')
  const file = await pending
  expect(file.suggestedFilename()).toBe(name + '.xlsx')
  const { default: ExcelJS } = await import('exceljs')
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(await file.path())
  expect(book.getWorksheet('metadata')!.state).toBe('hidden')
  const sheet = book.getWorksheet(name)!
  expect(sheet.getRow(1).hidden).toBe(true)
  const values = (n: number) =>
    Array.from(
      { length: sheet.columnCount },
      (_, i) => sheet.getCell(n, i + 1).value,
    )
  return {
    keys: values(1),
    headers: values(2),
    rows: Array.from({ length: sheet.rowCount - 2 }, (_, i) => values(i + 3)),
  }
}

async function visibleHeaders(table: Locator) {
  const headers = await table
    .locator('thead th:not([data-kind="selection"]):not([data-kind="actions"])')
    .allTextContents()
  return headers.map((text) => text.replace(/ [▲▼]$/, '').trim())
}

async function fits(page: Page) {
  expect(
    await page.evaluate(() => {
      const main = document.querySelector('main')!
      return (
        document.documentElement.scrollWidth <= innerWidth + 1 &&
        main.scrollHeight <= main.clientHeight + 1
      )
    }),
  ).toBe(true)
}

async function addAlerts(page: Page, count: number) {
  await page.goto('/alerts')
  await expect(page.locator('main tbody tr').first()).toBeVisible()
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('process-workspace-v1')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const tx = db.transaction('entities', 'readwrite')
          const store = tx.objectStore('entities')
          const alert = store.get('alerts:alert-1')
          alert.onsuccess = () => {
            for (let index = 0; index < count; index++) {
              const id = 'report-' + index
              store.put({
                key: 'alerts:' + id,
                resource: 'alerts',
                entity: {
                  ...alert.result.entity,
                  id,
                  subject: 'Excel-' + index,
                  updatedAt: new Date(
                    Date.UTC(2026, 9, 1, 0, index),
                  ).toISOString(),
                },
              })
            }
          }
          tx.oncomplete = () => {
            db.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      }),
    count,
  )
  await page.goto('/alerts?subject=Excel-')
}

test('警告センターの適用済み条件と並び順で未表示のページも出力する', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 749 })
  await addAlerts(page, 113)
  const table = page.getByRole('table', { name: '警告センター' })
  await expect(table.locator('tbody tr')).toHaveCount(100)
  await page.getByRole('button', { name: '次のページ' }).click()
  await expect(table.locator('tbody tr')).toHaveCount(13)
  await table.getByRole('button', { name: '更新日時', exact: true }).click()
  await expect(table.locator('tbody tr').first()).toContainText('Excel-0')
  await page
    .getByRole('textbox', { name: '件名', exact: true })
    .fill('not yet applied')
  await page.screenshot({ path: folder + 'report-alerts.png' })
  const result = await download(page, 'alerts')
  expect(result.headers).toEqual(await visibleHeaders(table))
  const subject = result.keys.indexOf('subject')
  expect(result.headers[subject]).toBe('件名')
  expect(result.keys).not.toContain('actions')
  expect(result.rows.map((row) => row[subject])).toEqual(
    Array.from({ length: 113 }, (_, i) => 'Excel-' + i),
  )
  expect(result.rows[0][result.keys.indexOf('recipientIds')]).toBe(
    'Workspace User',
  )
  expect(result.rows[0][result.keys.indexOf('status')]).toBe('未確認')
  expect(JSON.stringify(result.rows)).not.toMatch(
    /project-1|process-1-3|user-local|not yet applied/,
  )
  await fits(page)
})

test('1万行を超える警告をブラウザー内で非同期出力し、途中で取り消せる', async ({
  page,
}) => {
  test.setTimeout(150000)
  await addAlerts(page, 10001)
  await expect(page.locator('main tbody tr')).toHaveCount(100, {
    timeout: 30000,
  })
  const button = page.getByRole('button', { name: 'Excel に出力' })
  await expect(button).toBeEnabled({ timeout: 30000 })
  let received = 0
  page.on('download', () => {
    received++
  })
  await button.click()
  const dialog = page.getByRole('dialog', { name: 'Excel に出力' })
  await dialog.getByRole('button', { name: 'キャンセル' }).click()
  await expect(dialog).toBeHidden()
  const background = page.waitForEvent('worker', {
    predicate: (worker) => worker.url().includes('report.worker'),
    timeout: 90000,
  })
  const [result] = await Promise.all([
    download(page, 'alerts', undefined, 90000),
    background,
  ])
  expect(received).toBe(1)
  expect(result.rows).toHaveLength(10001)
  const subject = result.keys.indexOf('subject')
  expect(result.rows[0][subject]).toBe('Excel-10000')
  expect(result.rows.at(-1)![subject]).toBe('Excel-0')
})

test('自分の作業は表示中のタブと絞り込みだけを出力し、下書き本文を含めない', async ({
  page,
}) => {
  test.setTimeout(75000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/my-work')
  await page
    .getByRole('group', { name: '絞り込み' })
    .getByRole('button', { name: '遅れ' })
    .click()
  const table = page.locator('main table')
  await expect(table.locator('tbody tr').first()).toBeVisible()
  await page.screenshot({ path: folder + 'report-my-work.png' })
  const visible = await table
    .locator('tbody tr')
    .evaluateAll((rows) =>
      rows.map((row) =>
        Array.from(row.querySelectorAll('td'), (td) => td.textContent?.trim()),
      ),
    )
  const processes = await download(page, 'my-processes')
  expect(processes.headers).toEqual(await visibleHeaders(table))
  expect(processes.rows).toEqual(visible)
  await fits(page)
  for (const [label, name] of [
    ['担当案件', 'assigned'],
    ['編集中', 'draft'],
    ['最近編集', 'edited'],
    ['最近閲覧', 'viewed'],
  ]) {
    await page.getByRole('tab', { name: label, exact: true }).click()
    await expect(table.locator('tbody tr').first()).toBeVisible()
    const result = await download(page, 'my-' + name)
    expect(result.rows).toHaveLength(await table.locator('tbody tr').count())
    expect(result.rows.length).toBeGreaterThan(0)
    expect(result.keys).toEqual(
      name === 'assigned'
        ? ['name', 'code']
        : ['title', 'projectId', 'updatedAt'],
    )
    expect(JSON.stringify(result.rows)).not.toMatch(
      /project-[1-4]|作業メモ|user-local/,
    )
    if (name === 'draft')
      await page.screenshot({ path: folder + 'report-drafts.png' })
    await fits(page)
  }
})

test('負荷は期間内の画面外のセルと単位別の工数、寄与工程は開いたセルの工程を出力する', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.setViewportSize({ width: 1440, height: 749 })
  await page.goto('/capacity?projectId=project-2')
  await page.getByLabel('開始日').fill('2026-10-05')
  await page.getByLabel('完了日').fill('2026-12-01')
  const timeline = page.getByRole('region', { name: '負荷', exact: true })
  await expect(timeline.getByText('作業班 2', { exact: true })).toBeVisible()
  const dateBox = (await page.getByLabel('開始日').boundingBox())!
  const exportBox = (await page
    .getByRole('button', { name: 'Excel に出力' })
    .boundingBox())!
  expect(exportBox.y).toBeLessThan(dateBox.y + dateBox.height)
  expect(exportBox.y + exportBox.height).toBeGreaterThan(dateBox.y)
  const result = await download(page, 'capacity')
  const target = result.rows.find(
    (row) =>
      row[result.keys.indexOf('resource')] === '作業班 2' &&
      row[result.keys.indexOf('period')] === '2026-11-16',
  )!
  expect(target[result.keys.indexOf('capacity')]).toBe(0)
  expect(target[result.keys.indexOf('demand')]).toBeGreaterThan(0)
  expect(target[result.keys.indexOf('ratio')]).toBeNull()
  expect(target[result.keys.indexOf('status')]).toBe('能力なし')
  await timeline.evaluate((element) => {
    element.scrollLeft = 36 * 42
  })
  const cell = timeline.getByRole('button', {
    name: /作業班 2.*2026-11-16.*能力なし/,
  })
  await expect(cell).toBeInViewport()
  await page.screenshot({ path: folder + 'report-capacity.png' })
  await cell.click()
  const drawer = page.getByRole('dialog', { name: '寄与工程' })
  await expect(
    drawer.getByRole('row').filter({ hasText: 'PJ-2026-002-4' }),
  ).toBeVisible()
  const detail = await download(page, 'capacity-processes', drawer)
  expect(detail.headers).toEqual(
    await visibleHeaders(drawer.getByRole('table')),
  )
  expect(detail.rows.map((row) => row[detail.keys.indexOf('code')])).toContain(
    'PJ-2026-002-4',
  )
  expect(detail.rows).toHaveLength(Number(target[result.keys.indexOf('count')]))
  expect(JSON.stringify(detail.rows)).not.toContain('project-2')
  await page.screenshot({ path: folder + 'report-contributors.png' })
})

test('英語・暗色で表の見出しと状態名を使え、1024pxでも出力できる', async ({
  page,
}) => {
  test.setTimeout(75000)
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto('/settings')
  await page.getByLabel('言語', { exact: true }).selectOption('en')
  await page.getByLabel('テーマ', { exact: true }).selectOption('dark')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Settings', exact: true }),
  ).toBeVisible()
  for (const [route, name] of [
    ['alerts', 'alerts'],
    ['my-work', 'my-processes'],
    ['capacity', 'capacity'],
  ]) {
    await page.goto('/' + route)
    if (route === 'capacity') {
      await page.getByLabel('Start date').fill('2026-10-05')
      await page.getByLabel('End date').fill('2026-12-01')
    }
    const button = page.getByRole('button', { name: 'Export to Excel' })
    await expect(button).toBeEnabled()
    await expect(button).toBeInViewport({ ratio: 0.99 })
    const result = await download(page, name)
    expect(result.rows.length).toBeGreaterThan(0)
    expect(result.headers.join(' ')).not.toMatch(/[ぁ-んァ-ン一-龥]/)
    if (route === 'alerts')
      expect(result.rows[0][result.keys.indexOf('status')]).toBe(
        'Unacknowledged',
      )
    await fits(page)
    await page.screenshot({ path: folder + 'report-' + route + '-en.png' })
  }
})
